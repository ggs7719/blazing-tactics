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
import { playBoardEffects, renderBoard } from './ui/boardRenderer.js';
import { renderHud, renderRosterBar, renderTopBar } from './ui/hud.js';

const app = document.getElementById('app');
app.innerHTML = `
  <div class="rotate-overlay" role="alert">
    <div class="rotate-icon">📱↻</div>
    <div class="rotate-title">請將手機橫向放置</div>
    <div class="rotate-desc">《烈焰戰棋》限制為橫向畫面遊玩，旋轉裝置後即可開始。</div>
  </div>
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

let rosterSelection = [...DEFAULT_HERO_IDS];
let state = createBattleState({ stage: STAGE_1, heroIds: rosterSelection, seed: 20261216 });
let activeEnemyId = null;
let isAnimating = false;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function renderAll() {
  const activeEnemy = activeEnemyId
    ? state.enemies.find((e) => e.id === activeEnemyId)
    : null;
  const activeEnemyLabel = activeEnemy
    ? `#${activeEnemy.intentOrder} ${activeEnemy.name}`
    : null;

  renderTopBar(topBarEl, state, activeEnemyLabel);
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
  renderBoard(boardWrapEl, state, handleTileClick, { activeEnemyId });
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
    onConfirmAttack: () => {
      if (isAnimating || !state.pendingPreview) return;
      const events = executeAttack(state, state.pendingPreview.attackerId, state.pendingPreview.targetPos);
      renderAll();
      if (events) playBoardEffects(boardWrapEl, events);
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
      activeEnemyId = enemyId;
      renderAll();
      await sleep(320);

      const events = executeSingleEnemyAction(state, enemyId);
      renderAll();
      playBoardEffects(boardWrapEl, events);
      await sleep(550);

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

  // 若尚未移動且點擊藍色可達格：執行移動
  if (!selectedHero.hasMoved) {
    const reachable = getReachableTiles(state, selectedHero);
    if (reachable.some((p) => p.x === x && p.y === y)) {
      moveHero(state, selectedHero.id, { x, y });
      renderAll();
    }
  }
}

renderAll();
