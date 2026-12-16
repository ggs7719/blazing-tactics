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
  getUnitAt
} from './engine/pathfinding.js';
import { getEnemyLockedAttackTiles } from './engine/enemyAi.js';
import { preloadAllAssets } from './ui/assets.js';
import { playBoardEffects, renderBoard } from './ui/boardRenderer.js';
import {
  renderCombatCutin,
  renderHelpModal,
  renderHud,
  renderRosterBar,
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
  <div class="help-overlay" id="help-overlay"></div>
  <div class="app-shell">
    <div class="top-bar" id="top-bar"></div>
    <div class="main-stage">
      <div class="board-column">
        <div class="board-wrap" id="board-wrap"></div>
      </div>
      <div class="side-column">
        <div class="roster-bar" id="roster-bar"></div>
        <div class="hud-panel" id="hud-panel"></div>
      </div>
    </div>
  </div>
`;

const topBarEl = document.getElementById('top-bar');
const rosterBarEl = document.getElementById('roster-bar');
const boardWrapEl = document.getElementById('board-wrap');
const hudPanelEl = document.getElementById('hud-panel');
const cutinEl = document.getElementById('combat-cutin');
const helpEl = document.getElementById('help-overlay');

let rosterSelection = [...DEFAULT_HERO_IDS];
let state = createBattleState({ stage: STAGE_1, heroIds: rosterSelection, seed: 20261216 });
let activeEnemyId = null;
let isAnimating = false;
let cutinEnabled = true;
let helpOpen = false;
const unitActions = {};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
    }
  });
  renderHelpModal(helpEl, helpOpen, () => {
    helpOpen = false;
    renderHelpModal(helpEl, helpOpen, null);
  });
  renderRosterBar(
    rosterBarEl,
    rosterSelection,
    (heroId) => {
      if (isAnimating) return;
      if (rosterSelection.includes(heroId)) {
        rosterSelection = rosterSelection.filter((id) => id !== heroId);
      } else if (rosterSelection.length < 3) {
        rosterSelection = [...rosterSelection, heroId];
      }
      renderAll();
    },
    () => {
      if (isAnimating || rosterSelection.length !== 3) return;
      state = createBattleState({ stage: STAGE_1, heroIds: rosterSelection, seed: 20261216 });
      renderAll();
    }
  );
  renderBoard(boardWrapEl, state, handleTileClick, { activeEnemyId, unitActions });
  renderHud(hudPanelEl, state, {
    onSelectHero: (heroId) => {
      if (isAnimating) return;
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
    onEndTurn: () => {
      if (isAnimating) return;
      runAnimatedEnemyTurn();
    },
    onRestart: () => {
      if (isAnimating) return;
      state = createBattleState({ stage: STAGE_1, heroIds: rosterSelection, seed: 20261216 });
      renderAll();
    },
    onConfirmAttack: async () => {
      if (isAnimating || !state.pendingPreview) return;
      const preview = state.pendingPreview;
      const attacker = state.heroes.find((h) => h.id === preview.attackerId);
      const defender = state.enemies.find((e) => e.id === preview.targetId);
      const events = executeAttack(state, preview.attackerId, preview.targetPos);
      if (!events) return;

      isAnimating = true;
      unitActions[attacker.id] = 'attack';
      unitActions[defender.id] = 'hurt';
      renderAll();
      playBoardEffects(boardWrapEl, events);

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

      delete unitActions[attacker.id];
      delete unitActions[defender.id];
      isAnimating = false;
      renderAll();
    },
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
      // 移動與待機圖像輪流播放，讓移動過程更生動
      unitActions[hero.id] = i % 2 === 0 ? 'walk' : 'idle';
      renderAll();
      await sleep(240);
    }
    delete unitActions[hero.id];
    // 回復為起始格再由引擎正式套用狀態，確保 movedFrom 正確
    hero.x = originalPos.x;
    hero.y = originalPos.y;
    moveHero(state, hero.id, targetPos);
    renderAll();
  } finally {
    delete unitActions[hero.id];
    isAnimating = false;
  }
}

async function runAnimatedEnemyTurn() {
  const orderIds = beginEnemyExecutePhase(state);
  if (orderIds.length === 0 && state.phase !== 'ENEMY_EXECUTE') return;

  isAnimating = true;
  try {
    for (const enemyId of orderIds) {
      const enemy = state.enemies.find((e) => e.id === enemyId);
      activeEnemyId = enemyId;
      renderAll();
      await sleep(340);

      const events = executeSingleEnemyAction(state, enemyId);
      const dmgEvent = events.find((e) => e.type === 'damage');
      const victim = dmgEvent
        ? state.heroes.find((h) => h.id === dmgEvent.unitId) ??
          state.enemies.find((e) => e.id === dmgEvent.unitId)
        : null;

      if (enemy) unitActions[enemy.id] = 'attack';
      if (victim) unitActions[victim.id] = 'hurt';
      renderAll();
      playBoardEffects(boardWrapEl, events);

      if (enemy && victim && dmgEvent) {
        await showCutin({
          attacker: enemy,
          defender: victim,
          skillName: enemy.attack.name,
          damage: dmgEvent.amount,
          note: '',
          isSweep: false
        }, 1050);
      } else {
        await sleep(550);
      }

      if (enemy) delete unitActions[enemy.id];
      if (victim) delete unitActions[victim.id];
      if (state.result) break;
    }

    activeEnemyId = null;
    finishEnemyExecutePhase(state);
    renderAll();
  } finally {
    activeEnemyId = null;
    isAnimating = false;
  }
}

function handleTileClick(x, y) {
  if (isAnimating || state.phase !== 'PLAYER_TURN' || state.result) return;

  const clickedUnit = getUnitAt(state, x, y);
  const selectedHero = state.heroes.find((h) => h.id === state.selectedHeroId && h.alive);

  // 僅點擊「我方英雄」才切換選取，避免誤觸敵方
  if (clickedUnit && clickedUnit.faction === 'hero') {
    selectHero(state, clickedUnit.id);
    renderAll();
    return;
  }

  // 若點擊射程內的敵人：開啟攻擊預覽
  if (selectedHero && !selectedHero.hasActed) {
    const attackTargets = getAttackableTargets(state, selectedHero);
    if (attackTargets.some((t) => t.x === x && t.y === y)) {
      previewAttack(state, selectedHero.id, { x, y });
      renderAll();
      return;
    }
  }

  // 若點擊射程外的敵人：於戰報列提示其鎖定意圖，不切換選取
  if (clickedUnit && clickedUnit.faction === 'enemy') {
    const locked = getEnemyLockedAttackTiles(clickedUnit, state.map.width, state.map.height);
    if (locked.length > 0) {
      state.logs.push(`#${clickedUnit.intentOrder} ${clickedUnit.name} 鎖定攻擊 (${locked[0].x},${locked[0].y})（${clickedUnit.targetName ?? '目標'}）`);
    } else {
      state.logs.push(`#${clickedUnit.intentOrder} ${clickedUnit.name} 本回合僅移動，無鎖定攻擊`);
    }
    renderAll();
    return;
  }

  if (!selectedHero || selectedHero.hasActed) return;

  // 若尚未移動且點擊藍色可達格：逐格播放移動動畫
  if (!selectedHero.hasMoved) {
    const reachable = getReachableTiles(state, selectedHero);
    if (reachable.some((p) => p.x === x && p.y === y)) {
      runAnimatedHeroMove(selectedHero, { x, y });
    }
  }
}

renderAll();
preloadAllAssets().then(() => {
  renderAll();
});
