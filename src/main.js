import './ui/style.css';
import { DEFAULT_HERO_IDS } from './data/heroes.js';
import { STAGE_1 } from './data/maps.js';
import {
  beginEnemyExecutePhase,
  cancelHeroMove,
  createBattleState,
  executeAttack,
  executeSingleEnemyAction,
  finishEnemyExecutePhase,
  moveHero,
  previewAttack,
  selectHero,
  waitHero
} from './engine/battleState.js';
import {
  findShortestPath,
  getAttackableTargets,
  getReachableTiles,
  getTile,
  getUnitAt
} from './engine/pathfinding.js';
import { calculateCombatPreviewNumbers } from './engine/combatMath.js';
import { getEnemyLockedAttackTiles } from './engine/enemyAi.js';
import { preloadAllAssets } from './ui/assets.js';
import { playBoardEffects, renderBoard } from './ui/boardRenderer.js';
import {
  renderCombatCutin,
  renderHelpModal,
  renderHud,
  renderMobileMenuModal,
  renderPhaseBanner,
  renderPreBattleModal,
  renderTopBar
} from './ui/hud.js';

const app = document.getElementById('app');
app.innerHTML = `
  <div class="rotate-overlay" role="alert">
    <div class="rotate-icon">📱↻</div>
    <div class="rotate-title">請將手機橫向放置</div>
    <div class="rotate-desc">《烈焰戰棋》限制為橫向畫面遊玩，旋轉裝置後即可開始。</div>
  </div>
  <div class="combat-cutin-overlay" id="combat-cutin"></div>
  <div class="phase-banner-overlay" id="phase-banner"></div>
  <div class="prebattle-overlay" id="prebattle-overlay"></div>
  <div class="help-overlay" id="help-overlay"></div>
  <div class="help-overlay" id="mobile-menu-overlay"></div>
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

const topBarEl = document.getElementById('top-bar');
const boardWrapEl = document.getElementById('board-wrap');
const hudPanelEl = document.getElementById('hud-panel');
const cutinEl = document.getElementById('combat-cutin');
const bannerEl = document.getElementById('phase-banner');
const prebattleEl = document.getElementById('prebattle-overlay');
const helpEl = document.getElementById('help-overlay');
const mobileMenuEl = document.getElementById('mobile-menu-overlay');

let rosterSelection = [...DEFAULT_HERO_IDS];
const nextRandomSeed = () => Math.floor(Math.random() * 0xffffffff);
let state = createBattleState({ stage: STAGE_1, heroIds: rosterSelection, seed: nextRandomSeed() });
let turnStartSnapshot = structuredClone(state);
let activeEnemyId = null;
let inspectedUnitId = null;
let inspectedTilePos = null;
let isAnimating = false;
let cutinEnabled = true;
let helpOpen = false;
let mobileMenuOpen = false;
let mobileTab = 'actions';
let prebattleOpen = true;
const unitActions = {};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function showPhaseBanner(banner, autoMs = 0) {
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
      prebattleOpen = true;
      renderAll();
    });
  });
}

function showCutin(cutinData, maxMs = 1150) {
  if (!cutinEnabled) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      renderCombatCutin(cutinEl, null, null);
      resolve();
    };
    const timer = setTimeout(done, maxMs);
    renderCombatCutin(cutinEl, cutinData, done);
  });
}

async function playTurn1Opening() {
  await showPhaseBanner({
    tone: 'player',
    title: `⚔ 戰鬥開始！${state.stage.name}`,
    subtitle: '第 1 回合 — 我方先攻，請指揮英雄移動或攻擊'
  }, 0);
}

function startNewBattle() {
  if (isAnimating) return;
  state = createBattleState({ stage: STAGE_1, heroIds: rosterSelection, seed: nextRandomSeed() });
  turnStartSnapshot = structuredClone(state);
  inspectedUnitId = null;
  inspectedTilePos = null;
  prebattleOpen = false;
  renderAll();
  playTurn1Opening();
}

async function confirmPendingAttack() {
  if (isAnimating || !state.pendingPreview) return;
  const preview = state.pendingPreview;
  const attacker = state.heroes.find((h) => h.id === preview.attackerId);
  const defender = state.enemies.find((e) => e.id === preview.targetId);

  isAnimating = true;
  unitActions[attacker.id] = 'attack';
  unitActions[defender.id] = 'hurt';
  renderAll();

  const note =
    preview.pushDistance > 0
      ? `推擠 ${preview.pushDir.label} ${preview.pushDistance} 格${preview.pushSim?.collision ? '（撞擊 +1）' : ''}`
      : '';
  await showCutin({
    attacker,
    defender,
    skillName: attacker.attack.name,
    damage: preview.totalTargetDamage,
    note,
    isSweep: false
  });

  const preHp = defender.hp;
  const events = executeAttack(state, preview.attackerId, preview.targetPos);
  delete unitActions[attacker.id];

  // 若有推擠位移，先以受擊前血量播放逐格位移，到位後再於新位置顯示傷害
  if (preview.pushSim?.moved) {
    const finalHp = defender.hp;
    const finalAlive = defender.alive;
    const sim = preview.pushSim;
    defender.alive = true;
    defender.hp = preHp;
    defender.x = sim.from.x;
    defender.y = sim.from.y;
    renderAll();
    await sleep(100);
    for (const step of sim.steps) {
      defender.x = step.x;
      defender.y = step.y;
      renderAll();
      await sleep(160);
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

  delete unitActions[defender.id];
  isAnimating = false;
  renderAll();
  if (events) playBoardEffects(boardWrapEl, events);

  if (state.result) {
    await showPhaseBanner({
      tone: state.result.status,
      title: state.result.status === 'victory' ? '🏆 戰鬥勝利！' : '💀 戰鬥失敗',
      subtitle: state.result.reason,
      showRestart: true
    }, 0);
  }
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
      subtitle: '此瀏覽器（如 iPhone Safari）不支援網頁按鈕隱藏網址列，請點瀏覽器「分享 → 加入主畫面」即可全螢幕遊玩！'
    }, 0);
    return;
  }

  try {
    const p = req.call(el, { navigationUI: 'hide' });
    if (p && typeof p.then === 'function') {
      p.then(() => {
        screen.orientation?.lock?.('landscape').catch(() => {});
      }).catch(() => {
        showPhaseBanner({
          tone: 'player',
          title: '📱 無法自動進入全螢幕',
          subtitle: '請使用瀏覽器選單「加入主畫面」或手動隱藏網址列以獲得完整畫面。'
        }, 0);
      });
    }
  } catch {
    showPhaseBanner({
      tone: 'player',
      title: '📱 手機全螢幕提示',
      subtitle: '請點瀏覽器「分享 → 加入主畫面」即可全螢幕遊玩！'
    }, 0);
  }
}

document.addEventListener('fullscreenchange', () => renderAll());
document.addEventListener('webkitfullscreenchange', () => renderAll());

function renderAll() {
  const activeEnemy = activeEnemyId
    ? state.enemies.find((e) => e.id === activeEnemyId)
    : null;
  const activeEnemyLabel = activeEnemy
    ? `#${activeEnemy.intentOrder} ${activeEnemy.name}`
    : null;

  renderTopBar(topBarEl, state, {
    activeEnemyName: activeEnemyLabel,
    cutinEnabled,
    isFullscreen: isDocFullscreen(),
    onToggleFullscreen: toggleFullscreen,
    onToggleCutin: () => {
      cutinEnabled = !cutinEnabled;
      renderAll();
    },
    onOpenHelp: () => {
      helpOpen = true;
      renderHelpModal(helpEl, helpOpen, () => {
        helpOpen = false;
        renderHelpModal(helpEl, helpOpen, null);
      });
    },
    onOpenRoster: () => {
      if (isAnimating) return;
      prebattleOpen = true;
      renderAll();
    },
    onOpenMobileMenu: () => {
      mobileMenuOpen = true;
      renderAll();
    }
  });
  renderMobileMenuModal(mobileMenuEl, mobileMenuOpen, {
    cutinEnabled,
    isFullscreen: isDocFullscreen(),
    onClose: () => {
      mobileMenuOpen = false;
      renderAll();
    },
    onOpenRoster: () => {
      if (isAnimating) return;
      prebattleOpen = true;
      renderAll();
    },
    onToggleFullscreen: toggleFullscreen,
    onToggleCutin: () => {
      cutinEnabled = !cutinEnabled;
      renderAll();
    },
    onOpenHelp: () => {
      helpOpen = true;
      renderAll();
    }
  });
  renderHelpModal(helpEl, helpOpen, () => {
    helpOpen = false;
    renderHelpModal(helpEl, helpOpen, null);
  });
  renderPreBattleModal(
    prebattleEl,
    prebattleOpen,
    rosterSelection,
    (heroId) => {
      if (rosterSelection.includes(heroId)) {
        rosterSelection = rosterSelection.filter((id) => id !== heroId);
      } else if (rosterSelection.length < 3) {
        rosterSelection = [...rosterSelection, heroId];
      }
      renderAll();
    },
    () => {
      if (rosterSelection.length !== 3) return;
      startNewBattle();
    }
  );
  renderBoard(boardWrapEl, state, handleTileClick, {
    activeEnemyId,
    unitActions,
    hideMovePreview: isAnimating
  });
  renderHud(hudPanelEl, state, {
    inspectedUnitId,
    inspectedTilePos,
    mobileTab,
    onChangeMobileTab: (tab) => {
      mobileTab = tab;
      renderAll();
    },
    onSelectHero: (heroId) => {
      if (isAnimating) return;
      inspectedUnitId = heroId;
      selectHero(state, heroId);
      renderAll();
    },
    onCancelMove: () => {
      if (isAnimating || !state.selectedHeroId) return;
      cancelHeroMove(state, state.selectedHeroId);
      renderAll();
    },
    onWaitHero: () => {
      if (isAnimating || !state.selectedHeroId) return;
      waitHero(state, state.selectedHeroId);
      renderAll();
    },
    onResetTurn: () => {
      if (isAnimating || state.phase !== 'PLAYER_TURN' || state.result) return;
      state = structuredClone(turnStartSnapshot);
      inspectedUnitId = null;
      inspectedTilePos = null;
      renderAll();
    },
    onEndTurn: () => {
      if (isAnimating) return;
      runAnimatedEnemyTurn();
    },
    onRestart: () => {
      if (isAnimating) return;
      prebattleOpen = true;
      renderAll();
    },
    onConfirmAttack: confirmPendingAttack,
    onCancelPreview: () => {
      if (isAnimating) return;
      state.pendingPreview = null;
      renderAll();
    }
  });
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
      renderAll();
      await sleep(130);
    }
    delete unitActions[hero.id];
    hero.x = originalPos.x;
    hero.y = originalPos.y;
    moveHero(state, hero.id, targetPos);
    isAnimating = false;
    renderAll();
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
      lockedOffset: enemy.lockedOffset,
      lockedDir: enemy.lockedDir
    });
    enemy.lockedOffset = null;
    enemy.x = rec.from.x;
    enemy.y = rec.from.y;
  }
  renderAll();

  for (const rec of moveRecords) {
    const enemy = state.enemies.find((e) => e.id === rec.enemyId);
    if (!enemy) continue;
    activeEnemyId = enemy.id;
    renderAll();
    await sleep(180);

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
      renderAll();
      await sleep(210);
    }
    delete unitActions[enemy.id];
    const saved = savedLocked.get(enemy.id);
    if (saved) {
      enemy.lockedOffset = saved.lockedOffset;
      enemy.lockedDir = saved.lockedDir;
    }
    activeEnemyId = null;
    renderAll();
    await sleep(160);
  }
}

async function runAnimatedEnemyTurn() {
  const orderIds = beginEnemyExecutePhase(state);
  if (orderIds.length === 0 && state.phase !== 'ENEMY_EXECUTE') return;

  isAnimating = true;
  try {
    await showPhaseBanner({
      tone: 'enemy',
      title: '⚔ 敵方行動階段',
      subtitle: '敵人將依序執行鎖定的紅格攻擊'
    }, 850);

    for (const enemyId of orderIds) {
      const enemy = state.enemies.find((e) => e.id === enemyId);
      activeEnemyId = enemyId;
      renderAll();
      await sleep(240);

      const locked = enemy ? getEnemyLockedAttackTiles(enemy, state.map.width, state.map.height) : [];
      let previewVictim = null;
      let previewDmg = 0;
      if (locked.length > 0) {
        const v = getUnitAt(state, locked[0].x, locked[0].y);
        if (v) {
          previewVictim = v;
          const vTile = getTile(state, v.x, v.y);
          previewDmg = calculateCombatPreviewNumbers(enemy, v, vTile).damage;
        }
      }

      if (enemy && previewVictim && previewDmg > 0) {
        unitActions[enemy.id] = 'attack';
        unitActions[previewVictim.id] = 'hurt';
        renderAll();
        await showCutin({
          attacker: enemy,
          defender: previewVictim,
          skillName: enemy.attack.name,
          damage: previewDmg,
          note: '',
          isSweep: false
        }, 1050);
      }

      const events = executeSingleEnemyAction(state, enemyId);
      if (enemy) delete unitActions[enemy.id];
      if (previewVictim) delete unitActions[previewVictim.id];
      renderAll();
      playBoardEffects(boardWrapEl, events);
      await sleep(420);

      if (state.result) break;
    }

    activeEnemyId = null;
    const moveRecords = finishEnemyExecutePhase(state);

    if (state.result) {
      renderAll();
      await showPhaseBanner({
        tone: state.result.status,
        title: state.result.status === 'victory' ? '🏆 戰鬥勝利！' : '💀 戰鬥失敗',
        subtitle: state.result.reason,
        showRestart: true
      }, 0);
      return;
    }

    if (state.lastTurnReinforcements?.length > 0) {
      renderAll();
      const desc = state.lastTurnReinforcements
        .map((r) => `${r.name} 登場於 (${r.x},${r.y})`)
        .join('、');
      await showPhaseBanner({
        tone: 'enemy',
        title: '⚠ 敵軍增援登場！',
        subtitle: `第 ${state.turn} 回合：${desc}`
      }, 0);
    }

    await animateEnemyMoves(moveRecords);
    turnStartSnapshot = structuredClone(state);
    renderAll();
    await showPhaseBanner({
      tone: 'player',
      title: `第 ${state.turn} 回合 — 玩家階段`,
      subtitle: '敵人已鎖定新意圖紅格，請指揮英雄行動'
    }, 0);
  } finally {
    activeEnemyId = null;
    isAnimating = false;
  }
}

function handleTileClick(x, y) {
  if (isAnimating || prebattleOpen || state.phase !== 'PLAYER_TURN' || state.result) return;

  inspectedTilePos = { x, y };
  const clickedUnit = getUnitAt(state, x, y);
  const selectedHero = state.heroes.find((h) => h.id === state.selectedHeroId && h.alive);

  // 若點擊「我方英雄」：切換選取並置換介紹欄
  if (clickedUnit && clickedUnit.faction === 'hero') {
    inspectedUnitId = clickedUnit.id;
    selectHero(state, clickedUnit.id);
    renderAll();
    return;
  }

  // 若點擊射程內的敵人：若已開啟同一目標預覽則直接確認執行攻擊，否則開啟預覽
  if (selectedHero && !selectedHero.hasActed) {
    const attackTargets = getAttackableTargets(state, selectedHero);
    if (attackTargets.some((t) => t.x === x && t.y === y)) {
      if (
        state.pendingPreview &&
        state.pendingPreview.attackerId === selectedHero.id &&
        state.pendingPreview.targetPos.x === x &&
        state.pendingPreview.targetPos.y === y
      ) {
        confirmPendingAttack();
        return;
      }
      inspectedUnitId = clickedUnit?.id ?? null;
      previewAttack(state, selectedHero.id, { x, y });
      renderAll();
      return;
    }
  }

  // 若點擊射程外的敵人：置換介紹欄顯示該敵人資料（不保留舊說明）
  if (clickedUnit && clickedUnit.faction === 'enemy') {
    inspectedUnitId = clickedUnit.id;
    renderAll();
    return;
  }

  // 若尚未移動且點擊藍色可達格（即使已攻擊過亦可移動）：逐格播放移動動畫
  if (selectedHero && !selectedHero.hasMoved) {
    const reachable = getReachableTiles(state, selectedHero);
    if (reachable.some((p) => p.x === x && p.y === y)) {
      runAnimatedHeroMove(selectedHero, { x, y });
      return;
    }
  }

  // 點擊空地／地形時，取消英雄選取（移除移動與攻擊範圍色塊）、清除角色介紹欄並更新地形資訊
  selectHero(state, null);
  inspectedUnitId = null;
  renderAll();
}

renderAll();
preloadAllAssets().then(() => {
  renderAll();
});
