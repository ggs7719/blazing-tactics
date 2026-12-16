/**
 * 地形常數與試玩版地圖定義（依據規格書第 7 章）
 */
export const TERRAIN = {
  PLAIN: 'plain',
  FOREST: 'forest',
  SCORCHED: 'scorched',
  RIVER: 'river',
  MOUNTAIN: 'mountain',
  WALL: 'wall',
  ALTAR: 'altar',
  BUILDING: 'building'
};

export const TERRAIN_INFO = {
  [TERRAIN.PLAIN]: { label: '平地', moveCost: 1, passable: true, flammable: true, burnTicks: 1, rangedCover: 0 },
  [TERRAIN.FOREST]: { label: '森林', moveCost: 2, passable: true, flammable: true, burnTicks: 2, rangedCover: 1 },
  [TERRAIN.SCORCHED]: { label: '焦土', moveCost: 1, passable: true, flammable: false, burnTicks: 0, rangedCover: 0 },
  [TERRAIN.RIVER]: { label: '河川', moveCost: 2, passable: true, flammable: false, burnTicks: 0, rangedCover: 0 },
  [TERRAIN.MOUNTAIN]: { label: '山地', moveCost: Infinity, passable: false, flammable: false, burnTicks: 0, rangedCover: 0 },
  [TERRAIN.WALL]: { label: '城牆', moveCost: Infinity, passable: false, flammable: false, burnTicks: 0, rangedCover: 0 },
  [TERRAIN.ALTAR]: { label: '聖火祭壇', moveCost: Infinity, passable: false, flammable: false, burnTicks: 0, rangedCover: 0 },
  [TERRAIN.BUILDING]: { label: '城鎮建築', moveCost: Infinity, passable: false, flammable: false, burnTicks: 0, rangedCover: 0 }
};

export const STAGE_1 = {
  id: 1,
  name: '第 1 關：祭壇初火',
  missionText: '守住聖火祭壇 4 回合，或提前殲滅場上全部敵人。',
  objectiveType: 'altar',
  turnLimit: 4,
  guardianInitial: 8,
  // 規格書 7.3 第 1 關文字陣列（8x8）
  gridRows: [
    '.E..S.E.',
    '.FF..??.',
    '.FF.A...',
    '........',
    '..M..F..',
    '........',
    '.D.D.D..',
    '........'
  ],
  fixedEnemies: ['axe', 'sword'],
  randomEnemies: ['axe'],
  reinforcements: [
    { turn: 3, type: 'sword' }
  ]
};

/**
 * 解析 8x8 文字陣列為結構化地圖資料
 * 座標採 1-based（規格書 3.1：左上為 (1,1)）
 */
export function parseMapGrid(gridRows) {
  const height = gridRows.length;
  const width = gridRows[0]?.length ?? 0;
  const tiles = [];
  const deployPositions = [];
  const fixedEnemyPositions = [];
  const randomEnemyCandidates = [];
  const spawnPositions = [];
  const structures = [];

  for (let y = 1; y <= height; y++) {
    const row = [];
    const line = gridRows[y - 1];
    for (let x = 1; x <= width; x++) {
      const ch = line[x - 1];
      let terrain = TERRAIN.PLAIN;

      if (ch === 'F') terrain = TERRAIN.FOREST;
      else if (ch === 'R') terrain = TERRAIN.RIVER;
      else if (ch === 'M') terrain = TERRAIN.MOUNTAIN;
      else if (ch === 'W') terrain = TERRAIN.WALL;
      else if (ch === 'A') {
        terrain = TERRAIN.ALTAR;
        structures.push({ id: `altar_${x}_${y}`, type: 'altar', name: '聖火祭壇', x, y });
      } else if (ch === 'B') {
        terrain = TERRAIN.BUILDING;
        structures.push({ id: `building_${x}_${y}`, type: 'building', name: '城鎮建築', x, y });
      } else if (ch === 'D') {
        deployPositions.push({ x, y });
      } else if (ch === 'E') {
        fixedEnemyPositions.push({ x, y });
      } else if (ch === '?') {
        randomEnemyCandidates.push({ x, y });
      } else if (ch === 'S') {
        spawnPositions.push({ x, y });
      }

      row.push({
        x,
        y,
        terrain,
        rawChar: ch,
        burningTicks: 0
      });
    }
    tiles.push(row);
  }

  return {
    width,
    height,
    tiles,
    deployPositions,
    fixedEnemyPositions,
    randomEnemyCandidates,
    spawnPositions,
    structures
  };
}
