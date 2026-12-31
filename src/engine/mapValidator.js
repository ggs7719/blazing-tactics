import { TERRAIN, TERRAIN_INFO, parseMapGrid } from '../data/maps.js';
import { DIRECTIONS } from './combatMath.js';

/**
 * 依規格書 7.4 自動驗證地圖合法性（涵蓋第 1–5 關）
 */
export function validateMapStage(stage) {
  const errors = [];
  const rows = stage.gridRows;

  if (rows.length !== 8 || rows.some((r) => r.length !== 8)) {
    errors.push('地圖尺寸必須恰好為 8×8');
    return { valid: false, errors };
  }

  const parsed = parseMapGrid(rows);

  // 祭壇 / 建築數量檢查
  const altars = parsed.structures.filter((s) => s.type === 'altar');
  const buildings = parsed.structures.filter((s) => s.type === 'building');
  if ((stage.objectiveType === 'altar' || stage.objectiveType === 'boss') && altars.length !== 1) {
    errors.push(`祭壇關必須恰好有 1 個 A，目前為 ${altars.length}`);
  }
  if (stage.objectiveType === 'town' && buildings.length !== stage.expectedBuildings) {
    errors.push(`城鎮關必須有 ${stage.expectedBuildings} 個 B，目前為 ${buildings.length}`);
  }
  if (stage.hasBoss && !parsed.bossPosition) {
    errors.push('Boss 關必須有 1 個 K（卡爾斯初始位置）');
  }

  // 部署區恰好 3 格
  if (parsed.deployPositions.length !== 3) {
    errors.push(`部署區 D 必須恰好為 3 格，目前為 ${parsed.deployPositions.length}`);
  }

  // 敵人數量一致檢查
  if (parsed.fixedEnemyPositions.length !== stage.fixedEnemies.length) {
    errors.push('固定敵人 E 數量與關卡設定不一致');
  }
  if (parsed.randomEnemyCandidates.length < stage.randomEnemies.length) {
    errors.push('隨機候選格 ? 數量不足');
  }
  if ((stage.reinforcements?.length ?? 0) > 0 && parsed.spawnPositions.length === 0) {
    errors.push('有增援設定但地圖缺少 S 格');
  }

  // 單一森林連通區塊不超過 6 格（規格書 4.7 / 7.4）
  const visitedForest = new Set();
  for (let y = 1; y <= 8; y++) {
    for (let x = 1; x <= 8; x++) {
      const tile = parsed.tiles[y - 1][x - 1];
      const key = `${x},${y}`;
      if (tile.terrain !== TERRAIN.FOREST || visitedForest.has(key)) continue;

      const queue = [{ x, y }];
      visitedForest.add(key);
      let count = 0;

      while (queue.length > 0) {
        const cur = queue.shift();
        count++;
        for (const d of DIRECTIONS) {
          const nx = cur.x + d.dx;
          const ny = cur.y + d.dy;
          if (nx < 1 || nx > 8 || ny < 1 || ny > 8) continue;
          const nKey = `${nx},${ny}`;
          if (visitedForest.has(nKey)) continue;
          if (parsed.tiles[ny - 1][nx - 1].terrain === TERRAIN.FOREST) {
            visitedForest.add(nKey);
            queue.push({ x: nx, y: ny });
          }
        }
      }

      if (count > 6) {
        errors.push(`森林區塊大小為 ${count} 格，超過上限 6 格`);
      }
    }
  }

  // 祭壇／建築相鄰至少 2 格非森林（規格書 4.7 / 7.4）
  for (const st of parsed.structures) {
    let nonForestAdj = 0;
    for (const d of DIRECTIONS) {
      const nx = st.x + d.dx;
      const ny = st.y + d.dy;
      if (nx < 1 || nx > 8 || ny < 1 || ny > 8) continue;
      const t = parsed.tiles[ny - 1][nx - 1];
      if (t.terrain !== TERRAIN.FOREST && TERRAIN_INFO[t.terrain].passable) {
        nonForestAdj++;
      }
    }
    if (nonForestAdj < 2) {
      errors.push(`${st.name} (${st.x},${st.y}) 相鄰非森林可通行格不足 2 格`);
    }
  }

  // 所有敵人與部署區之間存在可通行路徑
  const reachableFromDeploy = new Set();
  const bfsQueue = [{ x: parsed.deployPositions[0].x, y: parsed.deployPositions[0].y }];
  reachableFromDeploy.add(`${bfsQueue[0].x},${bfsQueue[0].y}`);

  while (bfsQueue.length > 0) {
    const cur = bfsQueue.shift();
    for (const d of DIRECTIONS) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (nx < 1 || nx > 8 || ny < 1 || ny > 8) continue;
      const key = `${nx},${ny}`;
      if (reachableFromDeploy.has(key)) continue;
      const t = parsed.tiles[ny - 1][nx - 1];
      if (TERRAIN_INFO[t.terrain].passable) {
        reachableFromDeploy.add(key);
        bfsQueue.push({ x: nx, y: ny });
      }
    }
  }

  const allCheckPos = [
    ...parsed.deployPositions,
    ...parsed.fixedEnemyPositions,
    ...parsed.randomEnemyCandidates,
    ...parsed.spawnPositions
  ];
  if (parsed.bossPosition) allCheckPos.push(parsed.bossPosition);

  for (const pos of allCheckPos) {
    if (!reachableFromDeploy.has(`${pos.x},${pos.y}`)) {
      errors.push(`座標 (${pos.x},${pos.y}) 無法與部署區連通`);
    }
  }

  return { valid: errors.length === 0, errors };
}
