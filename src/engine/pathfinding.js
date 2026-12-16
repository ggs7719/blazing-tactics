import { TERRAIN_INFO } from '../data/maps.js';
import { DIRECTIONS, isInBounds, manhattan } from './combatMath.js';

export function getTile(state, x, y) {
  if (!isInBounds(x, y, state.map.width, state.map.height)) return null;
  return state.map.tiles[y - 1][x - 1];
}

export function getUnitAt(state, x, y) {
  for (const h of state.heroes) {
    if (h.alive && h.x === x && h.y === y) return h;
  }
  for (const e of state.enemies) {
    if (e.alive && e.x === x && e.y === y) return e;
  }
  return null;
}

export function getStructureAt(state, x, y) {
  return state.map.structures.find((s) => s.x === x && s.y === y) ?? null;
}

/**
 * 計算單位可移動範圍（規格書 3.3）：
 * - 一般格消耗 1；森林、河川消耗 2；山地、城牆、祭壇、建築不可進入
 * - 可穿過友軍格，不可穿過敵軍格；不可停在有人佔據的格子（自己目前位置除外）
 * - 依「上、右、下、左」順序展開，確保平手時結果完全可預測
 */
export function getReachableTiles(state, unit) {
  const maxMove = unit.move;
  const startKey = `${unit.x},${unit.y}`;
  const bestCost = new Map([[startKey, 0]]);
  const parent = new Map();
  const queue = [{ x: unit.x, y: unit.y, cost: 0 }];
  const stoppable = [];

  while (queue.length > 0) {
    // 取出目前花費最小的節點（Dijkstra）
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    const curKey = `${cur.x},${cur.y}`;

    if (cur.cost > (bestCost.get(curKey) ?? Infinity)) continue;

    const occupant = getUnitAt(state, cur.x, cur.y);
    if (!occupant || occupant.id === unit.id) {
      stoppable.push({ x: cur.x, y: cur.y, cost: cur.cost });
    }

    for (const dir of DIRECTIONS) {
      const nx = cur.x + dir.dx;
      const ny = cur.y + dir.dy;
      const tile = getTile(state, nx, ny);
      if (!tile) continue;

      const info = TERRAIN_INFO[tile.terrain];
      if (!info.passable) continue;

      const nextOccupant = getUnitAt(state, nx, ny);
      if (nextOccupant && nextOccupant.faction !== unit.faction) {
        continue; // 不可穿過敵軍格
      }

      const nextCost = cur.cost + info.moveCost;
      if (nextCost > maxMove) continue;

      const nKey = `${nx},${ny}`;
      if (nextCost < (bestCost.get(nKey) ?? Infinity)) {
        bestCost.set(nKey, nextCost);
        parent.set(nKey, curKey);
        queue.push({ x: nx, y: ny, cost: nextCost });
      }
    }
  }

  return stoppable;
}

/**
 * 計算單位從目前位置移動到 targetPos 的最短可行路徑（不含起點、含終點）
 */
export function findShortestPath(state, unit, targetPos) {
  const maxMove = unit.move;
  const startKey = `${unit.x},${unit.y}`;
  const targetKey = `${targetPos.x},${targetPos.y}`;
  if (startKey === targetKey) return [];

  const bestCost = new Map([[startKey, 0]]);
  const parent = new Map();
  const queue = [{ x: unit.x, y: unit.y, cost: 0 }];

  while (queue.length > 0) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    const curKey = `${cur.x},${cur.y}`;
    if (cur.cost > (bestCost.get(curKey) ?? Infinity)) continue;
    if (curKey === targetKey) break;

    for (const dir of DIRECTIONS) {
      const nx = cur.x + dir.dx;
      const ny = cur.y + dir.dy;
      const tile = getTile(state, nx, ny);
      if (!tile) continue;

      const info = TERRAIN_INFO[tile.terrain];
      if (!info.passable) continue;

      const nextOccupant = getUnitAt(state, nx, ny);
      if (nextOccupant && nextOccupant.faction !== unit.faction) continue;

      const nextCost = cur.cost + info.moveCost;
      if (nextCost > maxMove) continue;

      const nKey = `${nx},${ny}`;
      if (nextCost < (bestCost.get(nKey) ?? Infinity)) {
        bestCost.set(nKey, nextCost);
        parent.set(nKey, { x: cur.x, y: cur.y, key: curKey });
        queue.push({ x: nx, y: ny, cost: nextCost });
      }
    }
  }

  if (!parent.has(targetKey)) return [];

  const path = [];
  let cursor = { x: targetPos.x, y: targetPos.y, key: targetKey };
  while (cursor.key !== startKey) {
    path.unshift({ x: cursor.x, y: cursor.y });
    cursor = parent.get(cursor.key);
  }
  return path;
}

/**
 * 檢查某位置是否在攻擊射程內
 */
export function isWithinAttackRange(attackSpec, fromPos, targetPos) {
  const dist = manhattan(fromPos, targetPos);
  if (dist < attackSpec.minRange || dist > attackSpec.maxRange) return false;
  if (attackSpec.lineOnly) {
    return fromPos.x === targetPos.x || fromPos.y === targetPos.y;
  }
  return true;
}

/**
 * 取得單位從指定座標可攻擊的目標清單（英雄可攻擊敵人；可擴充對建築等）
 */
export function getAttackableTargets(state, unit, fromPos = { x: unit.x, y: unit.y }) {
  const targets = [];
  const opposingFaction = unit.faction === 'hero' ? 'enemy' : 'hero';
  const candidates = opposingFaction === 'enemy'
    ? state.enemies.filter((e) => e.alive)
    : state.heroes.filter((h) => h.alive);

  for (const target of candidates) {
    if (isWithinAttackRange(unit.attack, fromPos, target)) {
      targets.push({ kind: 'unit', unit: target, x: target.x, y: target.y });
    }
  }
  return targets;
}
