/**
 * 地形常數與試玩版 5 關地圖定義（依據規格書第 2、7 章）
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
  story: '黑焰軍前鋒逼近聖火祭壇，守住祭壇並善用推擠化危機為轉機。',
  missionText: '守住聖火祭壇 4 回合，或提前殲滅場上全部敵人。',
  objectiveType: 'altar',
  turnLimit: 4,
  guardianInitial: 8,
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
    { turn: 3, type: 'sword', spawnIndex: 0 }
  ]
};

export const STAGE_2 = {
  id: 2,
  name: '第 2 關：城鎮夜襲',
  story: '夜色中敵軍分兵突襲城鎮，弓兵正隔著屋舍瞄準居民！',
  missionText: '守住城鎮建築 5 回合，或提前殲滅場上全部敵人（河川可滅火）。',
  objectiveType: 'town',
  expectedBuildings: 3,
  turnLimit: 5,
  guardianInitial: 8,
  gridRows: [
    'E.E.E.??',
    '........',
    '.B.F..B.',
    '.FF.R...',
    '....R...',
    '..F.RB..',
    '.D.D.D..',
    '........'
  ],
  fixedEnemies: ['axe', 'axe', 'archer_enemy'],
  randomEnemies: ['sword'],
  reinforcements: []
};

export const STAGE_3 = {
  id: 3,
  name: '第 3 關：祭壇風口',
  story: '火焰法師現身林間，火勢一旦點燃森林就會連環蔓延！',
  missionText: '守住聖火祭壇 5 回合，或提前殲滅場上全部敵人。',
  objectiveType: 'altar',
  turnLimit: 5,
  guardianInitial: 8,
  gridRows: [
    'E.SE..E.',
    '.FF..FF.',
    '.FF.A...',
    '....FF?.',
    '.F..??F.',
    '..R.....',
    '.D.D.D..',
    '........'
  ],
  fixedEnemies: ['axe', 'archer_enemy', 'fire_mage'],
  randomEnemies: ['axe', 'sword'],
  reinforcements: [
    { turn: 3, type: 'sword', spawnIndex: 0 }
  ]
};

export const STAGE_4 = {
  id: 4,
  name: '第 4 關：城鎮圍攻',
  story: '四棟城鎮建築同時告急，背後更有敵軍包抄，必須學會取捨與控場。',
  missionText: '守住城鎮建築 6 回合，或提前殲滅場上全部敵人。',
  objectiveType: 'town',
  expectedBuildings: 4,
  turnLimit: 6,
  guardianInitial: 8,
  gridRows: [
    'E.E..E.E',
    '...???..',
    '.B....B.',
    '..FF.FF.',
    '..FF.FF.',
    '.B....B.',
    '.D.D.D..',
    'S......S'
  ],
  fixedEnemies: ['axe', 'axe', 'archer_enemy', 'fire_mage'],
  randomEnemies: ['axe', 'sword'],
  reinforcements: [
    { turn: 3, type: 'sword', spawnIndex: 0 },
    { turn: 5, type: 'sword', spawnIndex: 1 }
  ]
};

export const STAGE_5 = {
  id: 5,
  name: '第 5 關：祭壇決戰',
  story: '指揮官卡爾斯親率精銳強攻聖火祭壇，擊敗他即可終結戰火！',
  missionText: '於 7 回合內擊敗指揮官卡爾斯！',
  objectiveType: 'boss',
  turnLimit: 7,
  guardianInitial: 8,
  gridRows: [
    '...K....',
    '.E....E.',
    '.FF.A.F.',
    '.FF....?',
    '....FF..',
    '..R...?.',
    '.D.D.D..',
    '....S...'
  ],
  fixedEnemies: ['axe', 'sword'],
  randomEnemies: ['fire_mage'],
  hasBoss: true,
  reinforcements: [
    { turn: 3, type: 'archer_enemy', spawnIndex: 0 }
  ]
};

export const ALL_STAGES = [STAGE_1, STAGE_2, STAGE_3, STAGE_4, STAGE_5];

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
  let bossPosition = null;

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
      } else if (ch === 'K') {
        bossPosition = { x, y };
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
    structures,
    bossPosition
  };
}
