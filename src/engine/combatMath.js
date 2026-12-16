import { TERRAIN_INFO } from '../data/maps.js';

/**
 * 方向順序固定為：上、右、下、左（規格書 6.2）
 */
export const DIRECTIONS = [
  { key: 'up', label: '上', dx: 0, dy: -1 },
  { key: 'right', label: '右', dx: 1, dy: 0 },
  { key: 'down', label: '下', dx: 0, dy: 1 },
  { key: 'left', label: '左', dx: -1, dy: 0 }
];

export function manhattan(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function isInBounds(x, y, width = 8, height = 8) {
  return x >= 1 && x <= width && y >= 1 && y <= height;
}

/**
 * 計算推擠方向（遠離攻擊者，規格書 3.5 / 5.5）
 * 主軸方向優先；若 |dx| === |dy|（斜角），依「上、右、下、左」順序決定單一直線方向。
 */
export function getPushDirection(fromPos, toPos) {
  const dx = toPos.x - fromPos.x;
  const dy = toPos.y - fromPos.y;
  if (dx === 0 && dy === 0) return null;

  if (Math.abs(dx) > Math.abs(dy)) {
    return dx > 0 ? DIRECTIONS[1] : DIRECTIONS[3];
  }
  if (Math.abs(dy) > Math.abs(dx)) {
    return dy > 0 ? DIRECTIONS[2] : DIRECTIONS[0];
  }

  // |dx| === |dy|：依「上、右、下、左」順序決定
  if (dy < 0) return DIRECTIONS[0];
  if (dx > 0) return DIRECTIONS[1];
  if (dy > 0) return DIRECTIONS[2];
  return DIRECTIONS[3];
}

/**
 * 武器三角判定（規格書 3.4）：
 * 劍克斧、斧克槍、槍克劍；弓與魔法不參與。
 */
export function getWeaponTriangle(attackerWeapon, defenderWeapon) {
  const beats = {
    sword: 'axe',
    axe: 'lance',
    lance: 'sword'
  };

  if (!beats[attackerWeapon] || !beats[defenderWeapon]) {
    return { advantage: 'neutral', damageMod: 0, pushMod: 0 };
  }
  if (beats[attackerWeapon] === defenderWeapon) {
    return { advantage: 'advantage', damageMod: 1, pushMod: 1 };
  }
  if (beats[defenderWeapon] === attackerWeapon) {
    return { advantage: 'disadvantage', damageMod: -1, pushMod: 0 };
  }
  return { advantage: 'neutral', damageMod: 0, pushMod: 0 };
}

/**
 * 計算確定傷害與推擠距離（規格書 3.4）
 */
export function calculateCombatPreviewNumbers(attacker, targetUnit, targetTile) {
  const baseDamage = attacker.attack.damage;
  const basePush = attacker.attack.push ?? 0;

  // 攻擊祭壇或建築：敵人打建築固定守護值 -1（規格書 2.2 / 3.4）
  if (!targetUnit) {
    return {
      damage: baseDamage,
      pushDistance: 0,
      triangle: { advantage: 'neutral', damageMod: 0, pushMod: 0 },
      forestCoverMod: 0
    };
  }

  const triangle = getWeaponTriangle(attacker.weapon, targetUnit.weapon);
  const terrainInfo = TERRAIN_INFO[targetTile.terrain];
  const forestCoverMod = attacker.attack.isRanged ? -(terrainInfo?.rangedCover ?? 0) : 0;

  const finalDamage = Math.max(1, baseDamage + triangle.damageMod + forestCoverMod);
  const finalPush = basePush > 0 ? basePush + triangle.pushMod : 0;

  return {
    damage: finalDamage,
    pushDistance: finalPush,
    triangle,
    forestCoverMod
  };
}
