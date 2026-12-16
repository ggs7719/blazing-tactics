import './ui/style.css';
import { DEFAULT_HERO_IDS } from './data/heroes.js';
import { STAGE_1 } from './data/maps.js';
import {
  cancelHeroMove,
  createBattleState,
  endPlayerTurn,
  executeAttack,
  moveHero,
  previewAttack,
  selectHero,
  waitHero
} from './engine/battleState.js';
import { getAttackableTargets, getReachableTiles, getUnitAt } from './engine/pathfinding.js';
import { renderBoard } from './ui/boardRenderer.js';
import { renderHud, renderRosterBar, renderTopBar } from './ui/hud.js';

const app = document.getElementById('app');
app.innerHTML = `
  <div class="app-shell">
    <div class="top-bar" id="top-bar"></div>
    <div class="roster-bar" id="roster-bar"></div>
    <div class="board-wrap" id="board-wrap"></div>
    <div class="hud-panel" id="hud-panel"></div>
  </div>
`;

const topBarEl = document.getElementById('top-bar');
const rosterBarEl = document.getElementById('roster-bar');
const boardWrapEl = document.getElementById('board-wrap');
const hudPanelEl = document.getElementById('hud-panel');

let rosterSelection = [...DEFAULT_HERO_IDS];
let state = createBattleState({ stage: STAGE_1, heroIds: rosterSelection, seed: 20261216 });

function renderAll() {
  renderTopBar(topBarEl, state);
  renderRosterBar(
    rosterBarEl,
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
      state = createBattleState({ stage: STAGE_1, heroIds: rosterSelection, seed: 20261216 });
      renderAll();
    }
  );
  renderBoard(boardWrapEl, state, handleTileClick);
  renderHud(hudPanelEl, state, {
    onSelectHero: (heroId) => {
      selectHero(state, heroId);
      renderAll();
    },
    onCancelMove: () => {
      if (state.selectedHeroId) {
        cancelHeroMove(state, state.selectedHeroId);
        renderAll();
      }
    },
    onWaitHero: () => {
      if (state.selectedHeroId) {
        waitHero(state, state.selectedHeroId);
        renderAll();
      }
    },
    onEndTurn: () => {
      endPlayerTurn(state);
      renderAll();
    },
    onRestart: () => {
      state = createBattleState({ stage: STAGE_1, heroIds: rosterSelection, seed: 20261216 });
      renderAll();
    },
    onConfirmAttack: () => {
      if (state.pendingPreview) {
        executeAttack(state, state.pendingPreview.attackerId, state.pendingPreview.targetPos);
        renderAll();
      }
    },
    onCancelPreview: () => {
      state.pendingPreview = null;
      renderAll();
    }
  });
}

function handleTileClick(x, y) {
  if (state.phase !== 'PLAYER_TURN' || state.result) return;

  const clickedUnit = getUnitAt(state, x, y);
  const selectedHero = state.heroes.find((h) => h.id === state.selectedHeroId && h.alive);

  // 若點擊自己方英雄：切換選取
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
