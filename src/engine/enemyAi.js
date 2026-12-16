import { DIRECTIONS, getPushDirection, manhattan } from './combatMath.js';
import { getReachableTiles, isWithinAttackRange } from './pathfinding.js';

function getDirectionRankFromTarget(targetPos, attackerPos) {
  const dx = attackerPos.x - targetPos.x;
  const dy = attackerPos.y - targetPos.y;
  if (dx === 0 && dy < 0) return 0; // 上
  if (dx > 0 && dy === 0) return 1; // 右
  if (dx === 0 && dy > 0) return 2; // 下
  if (dx < 0 && dy === 0) return 3; // 左
  // 非正交方向（如遠程斜角）仍給予確定性排序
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
 * 計算單一敵人的意圖（規格書 6.2 確定性規則）：
 * 1. 依優先序選目標
 * 2. 以 BFS/Dijkstra 找移動範圍內能攻擊到目標的格子；多個時選離目標最近者，
 *    再平手時依「上、右、下、左」方向順序決定
 * 3. 移動並鎖定相對偏移量 lockedOffset（被推擠後攻擊格跟著平移）
 * 4. 攻擊不到任何目標時，朝優先目標移動到最近的位置，不鎖定攻擊
 */
export function computeSingleEnemyIntent(state, enemy) {
  if (!enemy.alive) return null;

  const reachable = getReachableTiles(state, enemy);

  for (const priorityType of enemy.priority) {
    const targets = getTargetsForPriority(state, priorityType);
    if (targets.length === 0) continue;

    const candidates = [];
    for (const target of targets) {
      for (const tilePos of reachable) {
        if (isWithinAttackRange(enemy.attack, tilePos, target)) {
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
      const lockedOffset = {
        dx: chosen.target.x - chosen.movePos.x,
        dy: chosen.target.y - chosen.movePos.y
      };
      const lockedDir = getPushDirection(chosen.movePos, chosen.target);

      return {
        moveTo: { x: chosen.movePos.x, y: chosen.movePos.y },
        lockedOffset,
        lockedDir,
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
      lockedOffset: null,
      lockedDir: null,
      targetKind: null,
      targetName: null
    };
  }

  return {
    moveTo: { x: enemy.x, y: enemy.y },
    lockedOffset: null,
    lockedDir: null,
    targetKind: null,
    targetName: null
  };
}

/**
 * 依敵人當前位置與鎖定的相對偏移量，取得目前紅格座標（推擠後自動平移）
 */
export function getEnemyLockedAttackTiles(enemy, mapWidth = 8, mapHeight = 8, overridePos = null) {
  if (!enemy.alive || !enemy.lockedOffset) return [];
  const baseX = overridePos ? overridePos.x : enemy.x;
  const baseY = overridePos ? overridePos.y : enemy.y;
  const tx = baseX + enemy.lockedOffset.dx;
  const ty = baseY + enemy.lockedOffset.dy;

  if (tx < 1 || tx > mapWidth || ty < 1 || ty > mapHeight) {
    return [];
  }

  return [
    {
      x: tx,
      y: ty,
      damage: enemy.attack.damage,
      push: enemy.attack.push ?? 0,
      dir: enemy.lockedDir,
      enemyId: enemy.id,
      intentOrder: enemy.intentOrder
    }
  ];
}

export { DIRECTIONS };
