import { TERRAIN, TERRAIN_INFO } from '../data/maps.js';
import { getTile, getUnitAt } from './pathfinding.js';

/**
 * 模擬推擠（規格書 3.5）：
 * 逐格檢查：
 * - 空地：繼續推
 * - 牆、山地、祭壇、建築或棋盤邊界：停在原地，被推者受 1 點撞擊傷害
 * - 其他單位：停在原地，被推者與被撞單位各受 1 點撞擊傷害
 * - 推入河川：標記解除燃燒；推入燃燒格：標記獲得燃燒
 */
export function simulatePush(state, targetId, dir, distance) {
  const target =
    state.enemies.find((e) => e.id === targetId && e.alive) ??
    state.heroes.find((h) => h.id === targetId && h.alive);

  if (!target || !dir || distance <= 0) {
    return {
      moved: false,
      from: target ? { x: target.x, y: target.y } : null,
      to: target ? { x: target.x, y: target.y } : null,
      steps: [],
      collision: null,
      collisionDamages: [],
      extinguished: false,
      ignited: false
    };
  }

  let curX = target.x;
  let curY = target.y;
  const steps = [];
  let collision = null;
  const collisionDamages = [];

  for (let i = 0; i < distance; i++) {
    const nx = curX + dir.dx;
    const ny = curY + dir.dy;
    const tile = getTile(state, nx, ny);

    // 棋盤邊界或不可進入地形（山地、城牆、祭壇、建築）
    if (!tile || !TERRAIN_INFO[tile.terrain].passable) {
      collision = {
        type: !tile ? 'boundary' : tile.terrain,
        x: nx,
        y: ny
      };
      collisionDamages.push({ unitId: target.id, amount: 1, reason: 'wall' });
      break;
    }

    // 格子上有其他單位
    const blocker = getUnitAt(state, nx, ny);
    if (blocker && blocker.id !== target.id) {
      collision = {
        type: 'unit',
        blockerId: blocker.id,
        x: nx,
        y: ny
      };
      collisionDamages.push({ unitId: target.id, amount: 1, reason: 'unit_collision' });
      collisionDamages.push({ unitId: blocker.id, amount: 1, reason: 'unit_collision' });
      break;
    }

    curX = nx;
    curY = ny;
    steps.push({ x: curX, y: curY });
  }

  const endTile = getTile(state, curX, curY);
  const extinguished = endTile?.terrain === TERRAIN.RIVER;
  const ignited = (endTile?.burningTicks ?? 0) > 0;

  return {
    moved: curX !== target.x || curY !== target.y,
    from: { x: target.x, y: target.y },
    to: { x: curX, y: curY },
    dir,
    steps,
    collision,
    collisionDamages,
    extinguished,
    ignited
  };
}
