import { TERRAIN } from '../data/maps.js';
import { getAllEnemyIntentTiles } from '../engine/battleState.js';
import { getAttackableTargets, getReachableTiles, getUnitAt } from '../engine/pathfinding.js';

const TERRAIN_ICON = {
  [TERRAIN.FOREST]: '🌲',
  [TERRAIN.RIVER]: '〰',
  [TERRAIN.MOUNTAIN]: '⛰',
  [TERRAIN.WALL]: '🧱',
  [TERRAIN.ALTAR]: '⛩',
  [TERRAIN.BUILDING]: '🏠',
  [TERRAIN.SCORCHED]: '·'
};

export function renderBoard(container, state, onTileClick, options = {}) {
  const { activeEnemyId = null } = options;
  container.innerHTML = '';
  const grid = document.createElement('div');
  grid.className = 'board-grid';

  const selectedHero = state.heroes.find((h) => h.id === state.selectedHeroId && h.alive);
  const reachableSet = new Set();
  const attackableSet = new Set();

  if (selectedHero && state.phase === 'PLAYER_TURN') {
    if (!selectedHero.hasMoved) {
      for (const p of getReachableTiles(state, selectedHero)) {
        reachableSet.add(`${p.x},${p.y}`);
      }
    }
    if (!selectedHero.hasActed) {
      for (const t of getAttackableTargets(state, selectedHero)) {
        attackableSet.add(`${t.x},${t.y}`);
      }
    }
  }

  // 敵人意圖紅格（全程可見）
  const intentMap = new Map();
  for (const it of getAllEnemyIntentTiles(state)) {
    const key = `${it.x},${it.y}`;
    if (!intentMap.has(key)) intentMap.set(key, []);
    intentMap.get(key).push(it);
  }

  // 攻擊預覽：推擠落點與新紅格
  const preview = state.pendingPreview;
  const pushLandingKey = preview?.pushSim ? `${preview.pushSim.to.x},${preview.pushSim.to.y}` : null;
  const pushHasCollision = Boolean(preview?.pushSim?.collision);
  const newIntentSet = new Set(
    (preview?.newEnemyIntentTiles ?? []).map((t) => `${t.x},${t.y}`)
  );

  // 增援提前一回合標示（規格書 2.3）
  const incomingReinforcement = state.pendingReinforcements.some(
    (r) => r.turn === state.turn + 1
  );
  const spawnSet = new Set(
    incomingReinforcement ? state.map.spawnPositions.map((p) => `${p.x},${p.y}`) : []
  );

  for (let y = 1; y <= state.map.height; y++) {
    for (let x = 1; x <= state.map.width; x++) {
      const tile = state.map.tiles[y - 1][x - 1];
      const key = `${x},${y}`;
      const el = document.createElement('div');
      el.className = `tile tile-${tile.terrain}`;
      el.dataset.x = String(x);
      el.dataset.y = String(y);

      if (reachableSet.has(key)) el.classList.add('is-reachable');
      if (attackableSet.has(key)) el.classList.add('is-attackable');
      if (selectedHero && selectedHero.x === x && selectedHero.y === y) {
        el.classList.add('is-selected');
      }

      const intents = intentMap.get(key);
      if (intents && intents.length > 0) {
        el.classList.add('has-intent');
        const totalDmg = intents.reduce((s, item) => s + item.damage, 0);
        const hitsStruct = intents.some((item) => item.hitsStructure);
        const badge = document.createElement('span');
        badge.className = `intent-badge ${hitsStruct ? 'intent-warn' : ''}`;
        badge.textContent = hitsStruct ? '⚠護-1' : `⚔${totalDmg}`;
        el.appendChild(badge);
      }

      if (pushLandingKey === key) {
        el.classList.add(pushHasCollision ? 'is-push-collision' : 'is-push-landing');
        const tag = document.createElement('span');
        tag.className = 'preview-tag';
        tag.textContent = pushHasCollision ? '撞擊1' : '落點';
        el.appendChild(tag);
      }

      if (newIntentSet.has(key)) {
        el.classList.add('is-new-intent');
        const tag = document.createElement('span');
        tag.className = 'preview-tag';
        tag.textContent = '新紅格';
        el.appendChild(tag);
      }

      if (spawnSet.has(key)) {
        const sp = document.createElement('span');
        sp.className = 'reinforce-tag';
        sp.textContent = '⚠增援';
        el.appendChild(sp);
      }

      const coord = document.createElement('span');
      coord.className = 'tile-coord';
      coord.textContent = `${x},${y}`;
      el.appendChild(coord);

      if (TERRAIN_ICON[tile.terrain]) {
        const tIcon = document.createElement('span');
        tIcon.className = 'tile-terrain-tag';
        tIcon.textContent = TERRAIN_ICON[tile.terrain];
        el.appendChild(tIcon);
      }

      const unit = getUnitAt(state, x, y);
      if (unit) {
        const token = document.createElement('div');
        const factionCls = unit.faction === 'hero' ? 'unit-hero' : 'unit-enemy';
        const actingCls = unit.id === activeEnemyId ? 'is-acting' : '';
        token.className = `unit-token ${factionCls} ${actingCls} ${unit.hasActed ? 'acted' : ''}`;
        token.style.background = unit.color;
        token.innerHTML = `
          <span>${unit.shortLabel}</span>
          <span class="unit-hp">${unit.hp}/${unit.maxHp}</span>
        `;
        if (unit.faction === 'enemy') {
          const order = document.createElement('span');
          order.className = 'unit-order';
          order.textContent = String(unit.intentOrder);
          token.appendChild(order);
        }
        el.appendChild(token);
      }

      el.addEventListener('click', () => onTileClick(x, y));
      grid.appendChild(el);
    }
  }

  container.appendChild(grid);
}

/**
 * 在棋盤格上播放傷害／撞擊／守護值減少的動態效果
 */
export function playBoardEffects(container, events = []) {
  for (const ev of events) {
    if (ev.type !== 'damage' && ev.type !== 'collision' && ev.type !== 'guardian') continue;
    const tileEl = container.querySelector(`.tile[data-x="${ev.x}"][data-y="${ev.y}"]`);
    if (!tileEl) continue;

    tileEl.classList.remove('fx-hit-shake');
    void tileEl.offsetWidth;
    tileEl.classList.add('fx-hit-shake');

    const pop = document.createElement('span');
    pop.className = `fx-dmg-pop ${ev.type === 'guardian' ? 'fx-guardian' : ''}`;
    if (ev.type === 'guardian') pop.textContent = `護-${ev.amount}`;
    else if (ev.type === 'collision') pop.textContent = `撞-${ev.amount}`;
    else pop.textContent = `-${ev.amount}`;

    tileEl.appendChild(pop);
    setTimeout(() => pop.remove(), 800);
  }
}
