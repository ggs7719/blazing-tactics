import './ui/style.css';
import { DEFAULT_HERO_IDS } from './data/heroes.js';
import { ALL_STAGES } from './data/maps.js';
import {
  applyDamageToUnit,
  beginEnemyExecutePhase,
  cancelHeroMove,
  checkBattleOutcome,
  createBattleState,
  executeAttack,
  executeSingleEnemyAction,
  finishRoundAndStartNext,
  getSkillTargetPositions,
  moveHero,
  previewAttack,
  selectHero,
  setActionMode,
  stepFireBurnDamage,
  stepFireExtinguish,
  stepFireGuardianCheck,
  stepFireSpread,
  swapDeployHeroes,
  waitHero
} from './engine/battleState.js';
import {
  applyRunUpgrade,
  createRunState,
  drawUpgradeChoices,
  finalizeRunFailureOrRetreat,
  getLobbyUpgradeCost,
  processStageClear
} from './engine/runState.js';
import {
  findShortestPath,
  getAttackableTargets,
  getReachableTiles,
  getTile,
  getUnitAt
} from './engine/pathfinding.js';
import { calculateCombatPreviewNumbers } from './engine/combatMath.js';
import { getEnemyLockedAttackTiles } from './engine/enemyAi.js';
import {
  clearAllProgress,
  clearRunProgress,
  loadLobbyProgress,
  loadRunProgress,
  loadSettings,
  saveLobbyProgress,
  saveRunProgress,
  saveSettings
} from './save/storage.js';
import { preloadAllAssets } from './ui/assets.js';
import { playBoardEffects, renderBoard } from './ui/boardRenderer.js';
import {
  renderCombatCutin,
  renderHelpModal,
  renderHud,
  renderPhaseBanner,
  renderTopBar
} from './ui/hud.js';
import {
  renderDeployScreen,
  renderHeroSelectScreen,
  renderLobbyScreen,
  renderResultScreen,
  renderUpgradeChoiceScreen
} from './ui/screens.js';
import { playSfx } from './ui/sfx.js';
import { getLoadedVersion, initVersionFetch } from './version.js';

const app = document.getElementById('app');

let lobby = loadLobbyProgress();
let settings = loadSettings();
const savedRunRes = loadRunProgress();
let savedRun = savedRunRes.run;
let corruptedNotice = savedRunRes.corrupted;

// screen: 'LOBBY' | 'HERO_SELECT' | 'DEPLOY' | 'BATTLE' | 'UPGRADE_CHOICE' | 'RESULT'
let screen = 'LOBBY';
let heroSelection = [...DEFAULT_HERO_IDS];
let heroSelectNotice = '';
let run = null;
let state = null;
let turnStartSnapshot = null;
let deploySelectedHeroId = null;

let activeEnemyId = null;
let inspectedUnitId = null;
let inspectedTilePos = null;
let isAnimating = false;
let guardianHit = false;
let helpOpen = false;
let skipRequested = false;
const unitActions = {};

const sleep = (ms) =>
  new Promise((resolve) => {
    if (skipRequested) {
      resolve();
      return;
    }
    setTimeout(resolve, ms);
  });

function getOverlays() {
  return {
    cutinEl: document.getElementById('combat-cutin'),
    bannerEl: document.getElementById('phase-banner'),
    helpEl: document.getElementById('help-overlay')
  };
}

function showPhaseBanner(banner, autoMs = 0) {
  const { bannerEl } = getOverlays();
  if (!bannerEl) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const close = () => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      renderPhaseBanner(bannerEl, null);
      resolve();
    };
    const timer = autoMs > 0 ? setTimeout(close, autoMs) : null;
    renderPhaseBanner(bannerEl, banner, close, () => {
      close();
      if (screen === 'BATTLE') {
        handleBattleResultTransition();
      }
    });
  });
}

function showCutin(cutinData, maxMs = 1100) {
  if (!settings.cutinEnabled) return Promise.resolve();
  const { cutinEl } = getOverlays();
  if (!cutinEl) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      renderCombatCutin(cutinEl, null, null);
      resolve();
    };
    const timer = setTimeout(done, settings.enemyFast ? Math.min(500, maxMs) : maxMs);
    renderCombatCutin(cutinEl, cutinData, done);
  });
}

function isDocFullscreen() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

function toggleFullscreen() {
  const el = document.documentElement;
  if (isDocFullscreen()) {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (exit) Promise.resolve(exit.call(document)).catch(() => {});
    return;
  }
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!req) {
    showPhaseBanner({
      tone: 'player',
      title: '📱 手機全螢幕提示',
      subtitle: '此瀏覽器（如 iPhone Safari）不支援網頁按鈕隱藏網址列，請點「分享 → 加入主畫面」即可全螢幕遊玩！'
    }, 0);
    return;
  }
  try {
    const p = req.call(el, { navigationUI: 'hide' });
    if (p && typeof p.then === 'function') {
      p.then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
    }
  } catch {
    // ignore
  }
}

document.addEventListener('fullscreenchange', () => renderApp());
document.addEventListener('webkitfullscreenchange', () => renderApp());

function persistRun() {
  if (!run) return;
  run.battleState = state;
  saveRunProgress(run);
  savedRun = run;
}

function prepareStageDeploy() {
  const stage = ALL_STAGES[run.stageIndex];
  const stageSeed = (run.seed + run.stageIndex * 7919) >>> 0;
  state = createBattleState({
    stage,
    heroRoster: run.roster,
    guardian: run.guardian,
    seed: stageSeed
  });
  run.stageGuardianStart = run.guardian;
  deploySelectedHeroId = null;
  screen = 'DEPLOY';
  persistRun();
  renderApp();
}

function handleBattleResultTransition() {
  if (!state?.result || !run) return;

  if (state.result.status === 'victory') {
    playSfx('victory', settings.sfxEnabled);
    const { finished } = processStageClear(run, state);
    lobby.bestGuardian = Math.max(lobby.bestGuardian, run.guardian);
    saveLobbyProgress(lobby);
    if (finished) {
      lobby.ember += run.emberEarned;
      lobby.clears += 1;
      saveLobbyProgress(lobby);
      clearRunProgress();
      savedRun = null;
      screen = 'RESULT';
    } else {
      saveRunProgress(run);
      savedRun = run;
      screen = 'UPGRADE_CHOICE';
    }
  } else {
    playSfx('defeat', settings.sfxEnabled);
    run.guardian = state.guardian;
    finalizeRunFailureOrRetreat(run, false);
    lobby.ember += run.emberEarned;
    saveLobbyProgress(lobby);
    clearRunProgress();
    savedRun = null;
    screen = 'RESULT';
  }
  state = null;
  renderApp();
}

function handleRetreat() {
  if (!run || isAnimating) return;
  finalizeRunFailureOrRetreat(run, true);
  lobby.ember += run.emberEarned;
  saveLobbyProgress(lobby);
  clearRunProgress();
  savedRun = null;
  state = null;
  screen = 'RESULT';
  renderApp();
}

function playEventSfx(events = []) {
  for (const ev of events) {
    if (ev.type === 'ignite' || ev.type === 'fire_spread') playSfx('ignite', settings.sfxEnabled);
    else if (ev.type === 'extinguish') playSfx('extinguish', settings.sfxEnabled);
    else if (ev.type === 'fire_damage' || ev.type === 'fire_guardian') playSfx('burn', settings.sfxEnabled);
    else if (ev.type === 'damage' || ev.type === 'collision') playSfx('hit', settings.sfxEnabled);
  }
}

async function confirmPendingAttack() {
  if (isAnimating || !state?.pendingPreview) return;
  const preview = state.pendingPreview;
  const attacker = state.heroes.find((h) => h.id === preview.attackerId);
  const defender = preview.targetId
    ? state.enemies.find((e) => e.id === preview.targetId) ??
      state.heroes.find((h) => h.id === preview.targetId)
    : null;

  isAnimating = true;
  if (attacker) unitActions[attacker.id] = 'attack';
  if (defender && defender.faction === 'enemy') unitActions[defender.id] = 'hurt';
  renderBattleView();

  if (defender && defender.faction === 'enemy' && preview.damage > 0) {
    const note =
      preview.pushDistance > 0 && preview.pushDir
        ? `推擠 ${preview.pushDir.label} ${preview.pushDistance} 格${preview.pushSim?.collision ? '（撞擊 +1）' : ''}`
        : preview.ignites
        ? '點燃目標格！'
        : '';
    await showCutin({
      attacker,
      defender,
      skillName: preview.isSkill ? preview.skillName : attacker.attack.name,
      damage: preview.totalTargetDamage,
      note,
      isSweep: false
    });
  } else {
    await sleep(220);
  }

  const preHp = defender ? defender.hp : 0;
  const events = executeAttack(state, preview.attackerId, preview.targetPos, Boolean(preview.isSkill));
  if (attacker) delete unitActions[attacker.id];

  if (defender && preview.pushSim?.moved) {
    const finalHp = defender.hp;
    const finalAlive = defender.alive;
    const sim = preview.pushSim;
    defender.alive = true;
    defender.hp = preHp;
    defender.x = sim.from.x;
    defender.y = sim.from.y;
    renderBattleView();
    await sleep(90);
    for (const step of sim.steps) {
      defender.x = step.x;
      defender.y = step.y;
      renderBattleView();
      await sleep(140);
    }
    defender.x = sim.to.x;
    defender.y = sim.to.y;
    defender.hp = finalHp;
    defender.alive = finalAlive;
    if (events) {
      for (const ev of events) {
        if (ev.type === 'damage' && ev.unitId === defender.id) {
          ev.x = sim.to.x;
          ev.y = sim.to.y;
        }
      }
    }
  }

  if (defender) delete unitActions[defender.id];
  isAnimating = false;
  persistRun();
  renderBattleView();

  const boardWrapEl = document.getElementById('board-wrap');
  if (events && boardWrapEl) {
    playBoardEffects(boardWrapEl, events);
    playEventSfx(events);
  }

  if (state.result) {
    await showPhaseBanner({
      tone: state.result.status,
      title: state.result.status === 'victory' ? '🏆 關卡勝利！' : '💀 戰鬥失敗',
      subtitle: state.result.reason,
      isFinalStage: Boolean(state.stage?.hasBoss),
      showRestart: true
    }, 0);
  }
}

async function runAnimatedHeroMove(hero, targetPos) {
  const path = findShortestPath(state, hero, targetPos);
  if (path.length === 0) return;

  const originalPos = { x: hero.x, y: hero.y };
  isAnimating = true;
  try {
    for (let i = 0; i < path.length; i++) {
      hero.x = path[i].x;
      hero.y = path[i].y;
      unitActions[hero.id] = i % 2 === 0 ? 'walk' : 'idle';
      renderBattleView();
      await sleep(110);
    }
    delete unitActions[hero.id];
    hero.x = originalPos.x;
    hero.y = originalPos.y;
    moveHero(state, hero.id, targetPos);
    isAnimating = false;
    persistRun();
    renderBattleView();
  } finally {
    delete unitActions[hero.id];
    isAnimating = false;
  }
}

async function animateEnemyMoves(moveRecords) {
  if (!moveRecords || moveRecords.length === 0) return;
  const savedLocked = new Map();
  for (const rec of moveRecords) {
    const enemy = state.enemies.find((e) => e.id === rec.enemyId);
    if (!enemy) continue;
    savedLocked.set(enemy.id, {
      lockedOffsets: enemy.lockedOffsets,
      lockedOffset: enemy.lockedOffset,
      lockedDir: enemy.lockedDir
    });
    enemy.lockedOffsets = [];
    enemy.lockedOffset = null;
    enemy.x = rec.from.x;
    enemy.y = rec.from.y;
  }
  renderBattleView();

  const stepDelay = settings.enemyFast ? 70 : 160;
  for (const rec of moveRecords) {
    const enemy = state.enemies.find((e) => e.id === rec.enemyId);
    if (!enemy) continue;
    activeEnemyId = enemy.id;
    renderBattleView();
    await sleep(settings.enemyFast ? 60 : 140);

    const dx = rec.to.x - rec.from.x;
    const dy = rec.to.y - rec.from.y;
    const steps = [];
    for (let sx = 0; sx < Math.abs(dx); sx++) {
      steps.push({ x: rec.from.x + Math.sign(dx) * (sx + 1), y: rec.from.y });
    }
    for (let sy = 0; sy < Math.abs(dy); sy++) {
      steps.push({ x: rec.to.x, y: rec.from.y + Math.sign(dy) * (sy + 1) });
    }

    for (let i = 0; i < steps.length; i++) {
      enemy.x = steps[i].x;
      enemy.y = steps[i].y;
      unitActions[enemy.id] = i % 2 === 0 ? 'walk' : 'idle';
      renderBattleView();
      await sleep(stepDelay);
    }
    delete unitActions[enemy.id];
    const saved = savedLocked.get(enemy.id);
    if (saved) {
      enemy.lockedOffsets = saved.lockedOffsets;
      enemy.lockedOffset = saved.lockedOffset;
      enemy.lockedDir = saved.lockedDir;
    }
    activeEnemyId = null;
    renderBattleView();
    await sleep(settings.enemyFast ? 50 : 120);
  }
}

async function runAnimatedFireResolution() {
  state.phase = 'FIRE_RESOLVE';
  const boardWrapEl = document.getElementById('board-wrap');
  const stepMs = settings.enemyFast ? 150 : 380;

  // 步驟 1：燃燒傷害
  const dmgEvents = stepFireBurnDamage(state, applyDamageToUnit);
  if (dmgEvents.length > 0) {
    renderBattleView();
    if (boardWrapEl) playBoardEffects(boardWrapEl, dmgEvents);
    playEventSfx(dmgEvents);
    await sleep(stepMs);
  }
  if (checkBattleOutcome(state)) return;

  // 步驟 2：守護值檢查
  const guardianEvents = stepFireGuardianCheck(state);
  if (guardianEvents.length > 0) {
    guardianHit = true;
    renderBattleView();
    if (boardWrapEl) playBoardEffects(boardWrapEl, guardianEvents);
    playEventSfx(guardianEvents);
    await sleep(stepMs);
    guardianHit = false;
  }
  if (checkBattleOutcome(state)) return;

  // 步驟 3：蔓延
  const { events: spreadEvents, newlyIgnitedKeys } = stepFireSpread(state);
  if (spreadEvents.length > 0) {
    renderBattleView();
    if (boardWrapEl) playBoardEffects(boardWrapEl, spreadEvents);
    playEventSfx(spreadEvents);
    await sleep(stepMs);
  }

  // 步驟 4：熄滅／森林轉焦土
  const extEvents = stepFireExtinguish(state, newlyIgnitedKeys);
  if (extEvents.length > 0) {
    renderBattleView();
    if (boardWrapEl) playBoardEffects(boardWrapEl, extEvents);
    await sleep(stepMs);
  }
}

async function runAnimatedEnemyTurn() {
  const orderIds = beginEnemyExecutePhase(state);
  if (orderIds.length === 0 && state.phase !== 'ENEMY_EXECUTE') return;

  isAnimating = true;
  skipRequested = false;
  const boardWrapEl = document.getElementById('board-wrap');

  try {
    renderBattleView();
    await showPhaseBanner({
      tone: 'enemy',
      title: '⚔ 敵方行動階段',
      subtitle: '敵人將依序執行鎖定的紅格攻擊'
    }, settings.enemyFast ? 450 : 800);

    for (const enemyId of orderIds) {
      const enemy = state.enemies.find((e) => e.id === enemyId);
      activeEnemyId = enemyId;
      renderBattleView();
      await sleep(settings.enemyFast ? 100 : 220);

      const locked = enemy ? getEnemyLockedAttackTiles(enemy, state.map.width, state.map.height) : [];
      let previewVictim = null;
      let previewDmg = 0;
      if (locked.length > 0) {
        for (const lt of locked) {
          const v = getUnitAt(state, lt.x, lt.y);
          if (v) {
            previewVictim = v;
            const vTile = getTile(state, v.x, v.y);
            const atkProxy = { ...enemy, attack: enemy.activeAttack ?? enemy.attack };
            previewDmg = calculateCombatPreviewNumbers(atkProxy, v, vTile).damage;
            break;
          }
        }
      }

      if (enemy && previewVictim && previewDmg > 0) {
        unitActions[enemy.id] = enemy.isSweep ? 'sweep' : 'attack';
        unitActions[previewVictim.id] = 'hurt';
        renderBattleView();
        await showCutin({
          attacker: enemy,
          defender: previewVictim,
          skillName: (enemy.activeAttack ?? enemy.attack).name,
          damage: previewDmg,
          note: enemy.isSweep ? '烈焰橫掃 3 格！' : '',
          isSweep: Boolean(enemy.isSweep)
        }, 950);
      }

      const events = executeSingleEnemyAction(state, enemyId);
      if (events.some((e) => e.type === 'guardian')) {
        guardianHit = true;
      }
      if (enemy) delete unitActions[enemy.id];
      if (previewVictim) delete unitActions[previewVictim.id];
      renderBattleView();
      if (boardWrapEl) playBoardEffects(boardWrapEl, events);
      playEventSfx(events);
      await sleep(settings.enemyFast ? 150 : 350);
      guardianHit = false;

      if (state.result) break;
    }

    activeEnemyId = null;

    if (!state.result) {
      await runAnimatedFireResolution();
    }

    const moveRecords = state.result ? [] : finishRoundAndStartNext(state);

    if (state.result) {
      persistRun();
      renderBattleView();
      await showPhaseBanner({
        tone: state.result.status,
        title: state.result.status === 'victory' ? '🏆 關卡勝利！' : '💀 戰鬥失敗',
        subtitle: state.result.reason,
        isFinalStage: Boolean(state.stage?.hasBoss),
        showRestart: true
      }, 0);
      return;
    }

    if (state.lastTurnReinforcements?.length > 0) {
      renderBattleView();
    }

    await animateEnemyMoves(moveRecords);
    turnStartSnapshot = structuredClone(state);
    persistRun();
    renderBattleView();

    let turnTitle = `第 ${state.turn} 回合 — 玩家階段`;
    let turnSub = '敵人已鎖定新意圖紅格，請指揮英雄行動';
    if (state.lastTurnReinforcements?.length > 0) {
      const desc = state.lastTurnReinforcements
        .map((r) => `${r.name} 登場於 (${r.x},${r.y})`)
        .join('、');
      turnTitle = `第 ${state.turn} 回合 — 玩家階段（⚠ 敵軍增援）`;
      turnSub = `增援登場：${desc}｜敵人已鎖定新意圖紅格，請指揮英雄行動`;
    }

    await showPhaseBanner({
      tone: 'player',
      title: turnTitle,
      subtitle: turnSub
    }, 0);
  } finally {
    activeEnemyId = null;
    guardianHit = false;
    isAnimating = false;
  }
}

function handleTileClick(x, y) {
  if (isAnimating) return;
  if (state.result) {
    inspectedTilePos = { x, y };
    const clickedUnit = getUnitAt(state, x, y);
    if (clickedUnit) {
      inspectedUnitId = clickedUnit.id;
    }
    renderBattleView();
    return;
  }
  if (state.phase !== 'PLAYER_TURN') return;

  inspectedTilePos = { x, y };
  const clickedUnit = getUnitAt(state, x, y);
  const selectedHero = state.heroes.find((h) => h.id === state.selectedHeroId && h.alive);

  // 若處於技能瞄準模式且點擊合法技能格
  if (selectedHero && state.actionMode === 'skill' && !selectedHero.hasActed) {
    const skillTargets = getSkillTargetPositions(state, selectedHero);
    if (skillTargets.some((t) => t.x === x && t.y === y)) {
      if (
        state.pendingPreview?.isSkill &&
        state.pendingPreview.attackerId === selectedHero.id &&
        state.pendingPreview.targetPos.x === x &&
        state.pendingPreview.targetPos.y === y
      ) {
        confirmPendingAttack();
        return;
      }
      inspectedUnitId = clickedUnit?.id ?? null;
      previewAttack(state, selectedHero.id, { x, y }, true);
      renderBattleView();
      return;
    }
  }

  // 若點擊「我方英雄」：切換選取並置換介紹欄
  if (clickedUnit && clickedUnit.faction === 'hero') {
    inspectedUnitId = clickedUnit.id;
    selectHero(state, clickedUnit.id);
    renderBattleView();
    return;
  }

  // 若點擊射程內的敵人：若已開啟同一目標預覽則直接確認執行攻擊，否則開啟預覽
  if (selectedHero && !selectedHero.hasActed) {
    const attackTargets = getAttackableTargets(state, selectedHero);
    if (attackTargets.some((t) => t.x === x && t.y === y)) {
      if (
        state.pendingPreview &&
        !state.pendingPreview.isSkill &&
        state.pendingPreview.attackerId === selectedHero.id &&
        state.pendingPreview.targetPos.x === x &&
        state.pendingPreview.targetPos.y === y
      ) {
        confirmPendingAttack();
        return;
      }
      inspectedUnitId = clickedUnit?.id ?? null;
      previewAttack(state, selectedHero.id, { x, y }, false);
      renderBattleView();
      return;
    }
  }

  // 若點擊射程外的敵人：置換介紹欄顯示該敵人資料
  if (clickedUnit && clickedUnit.faction === 'enemy') {
    inspectedUnitId = clickedUnit.id;
    renderBattleView();
    return;
  }

  // 若尚未移動且點擊藍色可達格（即使已攻擊過亦可移動）
  if (selectedHero && !selectedHero.hasMoved) {
    const reachable = getReachableTiles(state, selectedHero);
    if (reachable.some((p) => p.x === x && p.y === y)) {
      runAnimatedHeroMove(selectedHero, { x, y });
      return;
    }
  }

  // 點擊空地／地形時，取消英雄選取、清除介紹欄並更新地形資訊
  selectHero(state, null);
  inspectedUnitId = null;
  renderBattleView();
}

function renderBattleView() {
  const topBarEl = document.getElementById('top-bar');
  const boardWrapEl = document.getElementById('board-wrap');
  const hudPanelEl = document.getElementById('hud-panel');
  const helpEl = document.getElementById('help-overlay');
  if (!topBarEl || !boardWrapEl || !hudPanelEl || !state) return;

  const activeEnemy = activeEnemyId
    ? state.enemies.find((e) => e.id === activeEnemyId)
    : null;
  const activeEnemyLabel = activeEnemy
    ? `#${activeEnemy.intentOrder} ${activeEnemy.name}`
    : null;

  renderTopBar(topBarEl, state, {
    activeEnemyName: activeEnemyLabel,
    cutinEnabled: settings.cutinEnabled,
    isFullscreen: isDocFullscreen(),
    guardianHit,
    onToggleFullscreen: toggleFullscreen,
    onToggleCutin: () => {
      settings.cutinEnabled = !settings.cutinEnabled;
      saveSettings(settings);
      renderBattleView();
    },
    onOpenHelp: () => {
      helpOpen = true;
      renderHelpModal(helpEl, helpOpen, () => {
        helpOpen = false;
        renderHelpModal(helpEl, helpOpen, null);
      });
    },
    onRetreat: () => {
      if (confirm('確定要撤退嗎？撤退會保留部分餘燼並結束本輪。')) {
        handleRetreat();
      }
    }
  });
  renderHelpModal(helpEl, helpOpen, () => {
    helpOpen = false;
    renderHelpModal(helpEl, helpOpen, null);
  });
  renderBoard(boardWrapEl, state, handleTileClick, {
    activeEnemyId,
    unitActions,
    hideMovePreview: isAnimating
  });
  renderHud(hudPanelEl, state, {
    inspectedUnitId,
    inspectedTilePos,
    onSelectHero: (heroId) => {
      if (isAnimating) return;
      inspectedUnitId = heroId;
      selectHero(state, heroId);
      renderBattleView();
    },
    onToggleSkill: () => {
      if (isAnimating || !state.selectedHeroId) return;
      setActionMode(state, state.actionMode === 'skill' ? 'attack' : 'skill');
      renderBattleView();
    },
    onCancelMove: () => {
      if (isAnimating || !state.selectedHeroId) return;
      cancelHeroMove(state, state.selectedHeroId);
      persistRun();
      renderBattleView();
    },
    onWaitHero: () => {
      if (isAnimating || !state.selectedHeroId) return;
      waitHero(state, state.selectedHeroId);
      persistRun();
      renderBattleView();
    },
    onResetTurn: () => {
      if (isAnimating || state.phase !== 'PLAYER_TURN' || state.result) return;
      state = structuredClone(turnStartSnapshot);
      inspectedUnitId = null;
      inspectedTilePos = null;
      persistRun();
      renderBattleView();
    },
    onEndTurn: () => {
      if (isAnimating) return;
      runAnimatedEnemyTurn();
    },
    onConfirmAttack: confirmPendingAttack,
    onCancelPreview: () => {
      if (isAnimating) return;
      state.pendingPreview = null;
      renderBattleView();
    },
    onProceedResult: () => {
      if (isAnimating || !state.result) return;
      handleBattleResultTransition();
    }
  });
}

function renderApp() {
  initVersionFetch();
  const rotateHtml = `
    <div class="rotate-overlay" role="alert">
      <div class="rotate-icon">📱↻</div>
      <div class="rotate-title">請將手機橫向放置</div>
      <div class="rotate-desc">《烈焰戰棋》限制為橫向畫面遊玩，旋轉裝置後即可開始。</div>
    </div>
  `;

  if (screen === 'LOBBY') {
    app.innerHTML = `${rotateHtml}<div id="screen-root"></div>`;
    renderLobbyScreen(document.getElementById('screen-root'), {
      lobby,
      hasSavedRun: Boolean(savedRun),
      settings,
      corruptedNotice,
      versionText: getLoadedVersion(),
      isFullscreen: isDocFullscreen(),
      handlers: {
        onToggleFullscreen: toggleFullscreen,
        onNewRun: () => {
          corruptedNotice = false;
          screen = 'HERO_SELECT';
          renderApp();
        },
        onContinueRun: () => {
          if (!savedRun) return;
          run = savedRun;
          if (run.phase === 'BATTLE' && run.battleState) {
            state = run.battleState;
            turnStartSnapshot = structuredClone(state);
            screen = 'BATTLE';
          } else if (run.phase === 'UPGRADE_CHOICE') {
            screen = 'UPGRADE_CHOICE';
          } else {
            prepareStageDeploy();
            return;
          }
          renderApp();
        },
        onBuyUpgrade: (upgradeId) => {
          const lvl = lobby.permanentUpgrades[upgradeId] ?? 0;
          const cost = getLobbyUpgradeCost(upgradeId, lvl);
          if (cost === null || lobby.ember < cost) return;
          lobby.ember -= cost;
          lobby.permanentUpgrades[upgradeId] = lvl + 1;
          saveLobbyProgress(lobby);
          renderApp();
        },
        onToggleSetting: (key, val) => {
          settings[key] = val;
          saveSettings(settings);
        },
        onClearAll: () => {
          if (!confirm('確定要清除所有大廳與一輪進度嗎？此操作無法復原。')) return;
          if (!confirm('再次確認：是否真的要清除全部存檔？')) return;
          clearAllProgress();
          lobby = loadLobbyProgress();
          savedRun = null;
          renderApp();
        }
      }
    });
    return;
  }

  if (screen === 'HERO_SELECT') {
    app.innerHTML = `${rotateHtml}<div id="screen-root"></div>`;
    renderHeroSelectScreen(
      document.getElementById('screen-root'),
      heroSelection,
      lobby.permanentUpgrades,
      {
        onToggleHero: (heroId) => {
          if (heroSelection.includes(heroId)) {
            heroSelection = heroSelection.filter((id) => id !== heroId);
            heroSelectNotice = '';
          } else if (heroSelection.length < 3) {
            heroSelection = [...heroSelection, heroId];
            heroSelectNotice = '';
          } else {
            heroSelectNotice = '已選滿 3 位出戰英雄，請先取消其中一位再更換！';
          }
          renderApp();
        },
        onBackLobby: () => {
          heroSelectNotice = '';
          screen = 'LOBBY';
          renderApp();
        },
        onConfirmHeroes: () => {
          if (heroSelection.length !== 3) return;
          heroSelectNotice = '';
          run = createRunState({
            heroIds: heroSelection,
            permanentUpgrades: lobby.permanentUpgrades
          });
          prepareStageDeploy();
        }
      },
      heroSelectNotice
    );
    return;
  }

  if (screen === 'DEPLOY') {
    app.innerHTML = `${rotateHtml}<div id="screen-root"></div>`;
    renderDeployScreen(
      document.getElementById('screen-root'),
      run,
      state,
      deploySelectedHeroId,
      {
        onDeployTileClick: (x, y) => {
          const clicked = getUnitAt(state, x, y);
          if (!clicked || clicked.faction !== 'hero') return;
          if (!deploySelectedHeroId) {
            deploySelectedHeroId = clicked.id;
          } else if (deploySelectedHeroId === clicked.id) {
            deploySelectedHeroId = null;
          } else {
            swapDeployHeroes(state, deploySelectedHeroId, clicked.id);
            deploySelectedHeroId = null;
          }
          renderApp();
        },
        onStartStage: () => {
          run.phase = 'BATTLE';
          screen = 'BATTLE';
          turnStartSnapshot = structuredClone(state);
          persistRun();
          renderApp();
          showPhaseBanner({
            tone: 'player',
            title: `⚔ ${state.stage.name}`,
            subtitle: `第 1 回合 — 我方先攻（${state.stage.missionText}）`
          }, 0);
        },
        onRetreat: handleRetreat
      }
    );
    return;
  }

  if (screen === 'UPGRADE_CHOICE') {
    app.innerHTML = `${rotateHtml}<div id="screen-root"></div>`;
    renderUpgradeChoiceScreen(document.getElementById('screen-root'), run, {
      onPickUpgrade: (upgradeId, targetHeroDefId) => {
        applyRunUpgrade(run, upgradeId, targetHeroDefId);
        prepareStageDeploy();
      },
      onReroll: () => {
        if (!run.rerollAvailable || run.rerollUsed) return;
        run.rerollUsed = true;
        run.currentUpgradeChoices = drawUpgradeChoices(run, 1);
        saveRunProgress(run);
        renderApp();
      }
    });
    return;
  }

  if (screen === 'RESULT') {
    app.innerHTML = `${rotateHtml}<div id="screen-root"></div>`;
    renderResultScreen(document.getElementById('screen-root'), run, {
      onReturnLobby: () => {
        run = null;
        screen = 'LOBBY';
        renderApp();
      }
    });
    return;
  }

  // screen === 'BATTLE'
  app.innerHTML = `
    ${rotateHtml}
    <div class="combat-cutin-overlay" id="combat-cutin"></div>
    <div class="phase-banner-overlay" id="phase-banner"></div>
    <div class="help-overlay" id="help-overlay"></div>
    <div class="app-shell">
      <div class="main-stage">
        <div class="board-column">
          <div class="board-wrap" id="board-wrap"></div>
        </div>
        <div class="side-column">
          <div class="top-bar" id="top-bar"></div>
          <div class="hud-panel" id="hud-panel"></div>
        </div>
      </div>
    </div>
  `;
  renderBattleView();
}

renderApp();
preloadAllAssets().then(() => {
  renderApp();
});
