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
import { getAttackableTargets, getReachableTiles, getUnitAt } from './engine/pathfinding.js';
import { preloadAllAssets } from './ui/assets.js';
import { playBoardEffects, renderBoard } from './ui/boardRenderer.js';
import {
  renderCombatCutin,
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

let rosterSelection = [...DEFAULT_HERO_IDS];
let state = createBattleState({ stage: STAGE_1, heroIds: rosterSelection, seed: 20261216 });
let activeEnemyId = null;
let isAnimating = false;
let cutinEnabled = true;
const unitActions = {};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function setTempUnitAction(unitId, action, durationMs = 500) {
  unitActions[unitId] = action;
  renderAll();
  setTimeout(() => {
    if (unitActions[unitId] === action) {
      delete unitActions[unitId];
      renderAll();
    }
  }, durationMs);
}

function showCutin(cutinData, maxMs = 1050) {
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
    }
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

async function runAnimatedEnemyTurn() {
  const orderIds = beginEnemyExecutePhase(state);
  if (orderIds.length === 0 && state.phase !== 'ENEMY_EXECUTE') return;

  isAnimating = true;
  try {
    for (const enemyId of orderIds) {
      const enemy = state.enemies.find((e) => e.id === enemyId);
      activeEnemyId = enemyId;
      renderAll();
      await sleep(300);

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
        }, 900);
      } else {
        await sleep(500);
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

  if (!selectedHero || selectedHero.hasActed) return;

  // 若點擊在攻擊射程內的敵人：開啟攻擊預覽
  const attackTargets = getAttackableTargets(state, selectedHero);
  if (attackTargets.some((t) => t.x === x && t.y === y)) {
    previewAttack(state, selectedHero.id, { x, y });
    renderAll();
    return;
  }

  // 若尚未移動且點擊藍色可達格：執行移動並播放 walk 動作約 0.45 秒
  if (!selectedHero.hasMoved) {
    const reachable = getReachableTiles(state, selectedHero);
    if (reachable.some((p) => p.x === x && p.y === y)) {
      if (moveHero(state, selectedHero.id, { x, y })) {
        setTempUnitAction(selectedHero.id, 'walk', 450);
      }
    }
  }
}

renderAll();
preloadAllAssets().then(() => {
  renderAll();
});
