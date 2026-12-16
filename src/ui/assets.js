import { TERRAIN } from '../data/maps.js';

const BASE = './assets/cut/';

export const ALL_ASSET_FILES = [
  'archer-attack.webp',
  'archer-hurt.webp',
  'archer-idle.webp',
  'archer-walk.webp',
  'axe-attack.webp',
  'axe-hurt.webp',
  'axe-idle.webp',
  'axe-walk.webp',
  'enemy-archer-attack.webp',
  'enemy-archer-hurt.webp',
  'enemy-archer-idle.webp',
  'enemy-archer-walk.webp',
  'fire-mage-attack.webp',
  'fire-mage-hurt.webp',
  'fire-mage-idle.webp',
  'fire-mage-walk.webp',
  'karls-attack.webp',
  'karls-hurt.webp',
  'karls-idle.webp',
  'karls-sweep.webp',
  'knight-attack.webp',
  'knight-hurt.webp',
  'knight-idle.webp',
  'knight-walk.webp',
  'lord-attack.webp',
  'lord-hurt.webp',
  'lord-idle.webp',
  'lord-walk.webp',
  'mage-attack.webp',
  'mage-hurt.webp',
  'mage-idle.webp',
  'mage-walk.webp',
  'portrait-archer.webp',
  'portrait-karls.webp',
  'portrait-knight.webp',
  'portrait-lord.webp',
  'portrait-mage.webp',
  'swordsman-attack.webp',
  'swordsman-hurt.webp',
  'swordsman-idle.webp',
  'swordsman-walk.webp',
  'tile-altar.webp',
  'tile-building.webp',
  'tile-forest.webp',
  'tile-mountain.webp',
  'tile-plain.webp',
  'tile-river.webp',
  'tile-scorched.webp',
  'tile-wall.webp'
];

const TERRAIN_FILE = {
  [TERRAIN.PLAIN]: 'tile-plain.webp',
  [TERRAIN.FOREST]: 'tile-forest.webp',
  [TERRAIN.SCORCHED]: 'tile-scorched.webp',
  [TERRAIN.RIVER]: 'tile-river.webp',
  [TERRAIN.MOUNTAIN]: 'tile-mountain.webp',
  [TERRAIN.WALL]: 'tile-wall.webp',
  [TERRAIN.ALTAR]: 'tile-altar.webp',
  [TERRAIN.BUILDING]: 'tile-building.webp'
};

const UNIT_PREFIX = {
  lord: 'lord',
  knight: 'knight',
  mage: 'mage',
  archer: 'archer',
  axe: 'axe',
  sword: 'swordsman',
  archer_enemy: 'enemy-archer',
  fire_mage: 'fire-mage',
  karls: 'karls'
};

const PORTRAIT_FILE = {
  lord: 'portrait-lord.webp',
  knight: 'portrait-knight.webp',
  mage: 'portrait-mage.webp',
  archer: 'portrait-archer.webp',
  karls: 'portrait-karls.webp'
};

const failedFiles = new Set();

export function markAssetFailed(filename) {
  failedFiles.add(filename);
}

export function isAssetAvailable(filename) {
  return Boolean(filename) && !failedFiles.has(filename);
}

export function getAssetUrl(filename) {
  return `${BASE}${filename}`;
}

export function getTerrainAssetFile(terrain) {
  return TERRAIN_FILE[terrain] ?? 'tile-plain.webp';
}

export function getUnitSpriteFile(defId, action = 'idle') {
  const prefix = UNIT_PREFIX[defId];
  if (!prefix) return null;
  if (prefix === 'karls' && action === 'walk') {
    return 'karls-idle.webp';
  }
  return `${prefix}-${action}.webp`;
}

export function getPortraitFile(defId) {
  return PORTRAIT_FILE[defId] ?? getUnitSpriteFile(defId, 'idle');
}

/**
 * 開局預載全部 49 張 WebP，避免切換動作時閃圖；失敗不卡住遊戲
 */
export function preloadAllAssets() {
  const tasks = ALL_ASSET_FILES.map(
    (filename) =>
      new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve({ filename, ok: true });
        img.onerror = () => {
          failedFiles.add(filename);
          resolve({ filename, ok: false });
        };
        img.src = getAssetUrl(filename);
      })
  );
  return Promise.all(tasks);
}
