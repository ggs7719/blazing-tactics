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
const processedUrls = new Map();

export function markAssetFailed(filename) {
  failedFiles.add(filename);
}

export function isAssetAvailable(filename) {
  return Boolean(filename) && !failedFiles.has(filename);
}

export function getAssetUrl(filename) {
  return processedUrls.get(filename) ?? `${BASE}${filename}`;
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
 * 清除魔道士法杖周圍殘留的亮白／淺藍去背光暈，讓畫面更自然
 */
function cleanMageHalo(img) {
  try {
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h) return null;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;

    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (a === 0) continue;
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const lum = (r + g + b) / 3;
      const sat = max === 0 ? 0 : (max - min) / max;

      // 針對高亮度、低飽和度或半透明的淺白/淺藍邊緣進行柔化透明處理
      if ((lum > 225 && sat < 0.22) || (a < 230 && lum > 195 && sat < 0.3)) {
        d[i + 3] = 0;
      } else if (lum > 200 && sat < 0.26) {
        const fade = Math.max(0, 1 - (lum - 200) / 30);
        d[i + 3] = Math.round(a * fade * 0.45);
      }
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

/**
 * 開局預載全部 49 張 WebP，避免切換動作時閃圖；失敗不卡住遊戲
 */
export function preloadAllAssets() {
  const tasks = ALL_ASSET_FILES.map(
    (filename) =>
      new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          if (filename.startsWith('mage-')) {
            const cleaned = cleanMageHalo(img);
            if (cleaned) processedUrls.set(filename, cleaned);
          }
          resolve({ filename, ok: true });
        };
        img.onerror = () => {
          failedFiles.add(filename);
          resolve({ filename, ok: false });
        };
        img.src = `${BASE}${filename}`;
      })
  );
  return Promise.all(tasks);
}
