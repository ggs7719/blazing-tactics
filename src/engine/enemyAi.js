import { TERRAIN_INFO } from '../data/maps.js';
import { DIRECTIONS, getPushDirection, manhattan } from './combatMath.js';
import { getReachableTiles, getTile, isWithinAttackRange } from './pathfinding.js';

function getDirectionRankFromTarget(targetPos, attackerPos) {
  const dx = attackerPos.x - targetPos.x;
  const dy = attackerPos.y - targetPos.y;
  if (dx === 0 && dy < 0) return 0; // 上
  if (dx > 0 && dy === 0) return 1; // 右
  if (dx === 0 && dy > 0) return 2; // 下
  if (dx < 0 && dy === 0) return 3; // 左
  if (dy < 0) return 4;
  if (dx > 0) return 5;
  if (dy > 0) return 6;
  return 7;
}

function getTargetsForPriority(state, priorityType) {
  if (priorityType === 'structure') {
    return state.map.structures.map((s) => ({
      kind: 'structure',
      id: s.id,
      name: s.name,
      x: s.x,
      y: s.y
    }));
  }
  if (priorityType === 'structure_adjacent') {
    const adjTargets = [];
    const seen = new Set();
    for (const s of state.map.structures) {
      for (const d of DIRECTIONS) {
        const nx = s.x + d.dx;
        const ny = s.y + d.dy;
        const key = `${nx},${ny}`;
        if (seen.has(key)) continue;
        const tile = getTile(state, nx, ny);
        if (tile && TERRAIN_INFO[tile.terrain].passable) {
          seen.add(key);
          const occupiedByEnemy = state.enemies.some((e) => e.alive && e.x === nx && e.y === ny);
          adjTargets.push({
            kind: 'structure_adjacent',
            id: `adj_${s.id}_${nx}_${ny}`,
            name: `${s.name}旁`,
            x: nx,
            y: ny,
            occupiedByEnemy,
            flammable: TERRAIN_INFO[tile.terrain].flammable && tile.burningTicks === 0
          });
        }
      }
    }
    // 優先避開友軍所在格，並優先點燃尚未起火且可燃的鄰格
    adjTargets.sort(
      (a, b) =>
        Number(a.occupiedByEnemy) - Number(b.occupiedByEnemy) ||
        Number(b.flammable) - Number(a.flammable)
    );
    return adjTargets;
  }
  if (priorityType === 'hero') {
    return state.heroes
      .filter((h) => h.alive)
      .map((h) => ({
        kind: 'hero',
        id: h.id,
        name: h.name,
        x: h.x,
        y: h.y
      }));
  }
  return [];
}

/**
 * 計算卡爾斯「烈焰橫掃」身前一排 3 格相對偏移量（規格書 6.3）
 */
function buildKarlsSweepOffsets(dir) {
  const perp = dir.dx === 0 ? { dx: 1, dy: 0 } : { dx: 0, dy: 1 };
  return [
    { dx: dir.dx - perp.dx, dy: dir.dy - perp.dy },
    { dx: dir.dx, dy: dir.dy },
    { dx: dir.dx + perp.dx, dy: dir.dy + perp.dy }
  ];
}

/**
 * 計算單一敵人的意圖（規格書 6.2 確定性規則）：
 * 1. 依優先序選目標
 * 2. 以 BFS/Dijkstra 找移動範圍內能攻擊到目標的格子；多個時選離目標最近者，
 *    再平手時依「上、右、下、左」方向順序決定
 * 3. 移動並鎖定相對偏移量 lockedOffsets（被推擠後攻擊格跟著平移）
 * 4. 攻擊不到任何目標時，朝優先目標移動到最近的位置，不鎖定攻擊
 */
export function computeSingleEnemyIntent(state, enemy) {
  if (!enemy.alive) return null;

  // 卡爾斯半血（生命 <= 6）後移動 +1（規格書 6.3）
  const effectiveMove = enemy.isBoss && enemy.hp <= 6 ? enemy.baseMove + 1 : enemy.move;
  const enemyForMove = { ...enemy, move: effectiveMove };
  const reachable = getReachableTiles(state, enemyForMove);

  // 卡爾斯每第 3 個意圖階段使用「烈焰橫掃」（規格書 6.3）
  const isKarlsSweep = Boolean(enemy.isBoss && enemy.intentCount > 0 && enemy.intentCount % 3 === 0);
  const attackSpec = isKarlsSweep ? enemy.sweepAttack : enemy.attack;

  // 難度調整方案 C：火焰法師對建築鄰格點火冷卻（每 2 回合最多對建築旁點火 1 次）
  const canIgniteStructure = !(enemy.igniteCooldown > 0);
  if (enemy.igniteCooldown > 0) {
    enemy.igniteCooldown -= 1;
  }

  for (const priorityType of enemy.priority) {
    if (priorityType === 'structure_adjacent' && !canIgniteStructure) continue;
    const targets = getTargetsForPriority(state, priorityType);
    if (targets.length === 0) continue;

    const candidates = [];
    for (const target of targets) {
      for (const tilePos of reachable) {
        if (isWithinAttackRange(attackSpec, tilePos, target)) {
          candidates.push({
            target,
            movePos: tilePos,
            distToTarget: manhattan(tilePos, target),
            enemyToTargetDist: manhattan(enemy, target),
            dirRank: getDirectionRankFromTarget(target, tilePos)
          });
        }
      }
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => {
        if (a.distToTarget !== b.distToTarget) return a.distToTarget - b.distToTarget;
        if (a.enemyToTargetDist !== b.enemyToTargetDist) return a.enemyToTargetDist - b.enemyToTargetDist;
        if (a.dirRank !== b.dirRank) return a.dirRank - b.dirRank;
        if (a.movePos.y !== b.movePos.y) return a.movePos.y - b.movePos.y;
        return a.movePos.x - b.movePos.x;
      });

      const chosen = candidates[0];
      const lockedDir = getPushDirection(chosen.movePos, chosen.target);
      const lockedOffsets = isKarlsSweep && lockedDir
        ? buildKarlsSweepOffsets(lockedDir)
        : [{ dx: chosen.target.x - chosen.movePos.x, dy: chosen.target.y - chosen.movePos.y }];

      if (priorityType === 'structure_adjacent') {
        enemy.igniteCooldown = 1;
      }

      return {
        moveTo: { x: chosen.movePos.x, y: chosen.movePos.y },
        lockedOffsets,
        lockedOffset: lockedOffsets[0],
        lockedDir,
        isSweep: isKarlsSweep,
        activeAttack: attackSpec,
        targetKind: chosen.target.kind,
        targetName: chosen.target.name
      };
    }
  }

  // 找不到可攻擊的目標：朝最高優先級中最近的目標移動，不鎖定攻擊
  for (const priorityType of enemy.priority) {
    const targets = getTargetsForPriority(state, priorityType);
    if (targets.length === 0) continue;

    const sortedTargets = [...targets].sort((a, b) => {
      const da = manhattan(enemy, a);
      const db = manhattan(enemy, b);
      if (da !== db) return da - db;
      if (a.y !== b.y) return a.y - b.y;
      return a.x - b.x;
    });

    const primaryTarget = sortedTargets[0];
    const sortedMoves = [...reachable].sort((a, b) => {
      const da = manhattan(a, primaryTarget);
      const db = manhattan(b, primaryTarget);
      if (da !== db) return da - db;
      if (a.cost !== b.cost) return a.cost - b.cost;
      if (a.y !== b.y) return a.y - b.y;
      return a.x - b.x;
    });

    return {
      moveTo: { x: sortedMoves[0].x, y: sortedMoves[0].y },
      lockedOffsets: [],
      lockedOffset: null,
      lockedDir: null,
      isSweep: false,
      activeAttack: enemy.attack,
      targetKind: null,
      targetName: null
    };
  }

  return {
    moveTo: { x: enemy.x, y: enemy.y },
    lockedOffsets: [],
    lockedOffset: null,
    lockedDir: null,
    isSweep: false,
    activeAttack: enemy.attack,
    targetKind: null,
    targetName: null
  };
}

/**
 * 依敵人當前位置與鎖定的相對偏移量，取得目前紅格座標（推擠後自動平移）
 */
export function getEnemyLockedAttackTiles(enemy, mapWidth = 8, mapHeight = 8, overridePos = null) {
  if (!enemy.alive) return [];
  const offsets =
    enemy.lockedOffsets?.length > 0
      ? enemy.lockedOffsets
      : enemy.lockedOffset
      ? [enemy.lockedOffset]
      : [];
  if (offsets.length === 0) return [];

  const baseX = overridePos ? overridePos.x : enemy.x;
  const baseY = overridePos ? overridePos.y : enemy.y;
  const atk = enemy.activeAttack ?? enemy.attack;
  const tiles = [];

  for (const off of offsets) {
    const tx = baseX + off.dx;
    const ty = baseY + off.dy;
    if (tx < 1 || tx > mapWidth || ty < 1 || ty > mapHeight) continue;
    tiles.push({
      x: tx,
      y: ty,
      damage: atk.damage,
      push: atk.push ?? 0,
      ignites: Boolean(atk.ignites),
      dir: enemy.lockedDir,
      enemyId: enemy.id,
      intentOrder: enemy.intentOrder,
      isSweep: Boolean(enemy.isSweep)
    });
  }
  return tiles;
}

export { DIRECTIONS };
