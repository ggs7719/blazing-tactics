/**
 * 敵種定義（依據規格書第 6 章）
 */
export const ENEMY_DEFS = {
  axe: {
    id: 'axe',
    name: '斧兵',
    weapon: 'axe',
    weaponLabel: '斧',
    maxHp: 4,
    move: 3,
    shortLabel: '斧',
    color: '#dc2626',
    attack: {
      name: '重斧砍擊',
      minRange: 1,
      maxRange: 1,
      lineOnly: false,
      damage: 2,
      push: 0,
      ignites: false,
      isRanged: false
    },
    priority: ['structure', 'hero']
  },
  sword: {
    id: 'sword',
    name: '劍兵',
    weapon: 'sword',
    weaponLabel: '劍',
    maxHp: 4,
    move: 4,
    shortLabel: '劍',
    color: '#ea580c',
    attack: {
      name: '突擊推斬',
      minRange: 1,
      maxRange: 1,
      lineOnly: false,
      damage: 1,
      push: 1,
      ignites: false,
      isRanged: false
    },
    priority: ['hero', 'structure']
  },
  archer_enemy: {
    id: 'archer_enemy',
    name: '弓兵',
    weapon: 'bow',
    weaponLabel: '弓',
    maxHp: 3,
    move: 3,
    shortLabel: '敵弓',
    color: '#b91c1c',
    attack: {
      name: '冷箭',
      minRange: 2,
      maxRange: 3,
      lineOnly: false,
      damage: 1,
      push: 0,
      ignites: false,
      isRanged: true
    },
    priority: ['structure', 'hero']
  },
  fire_mage: {
    id: 'fire_mage',
    name: '火焰法師',
    weapon: 'magic',
    weaponLabel: '魔',
    maxHp: 3,
    move: 3,
    shortLabel: '炎法',
    color: '#991b1b',
    attack: {
      name: '炎彈',
      minRange: 2,
      maxRange: 3,
      lineOnly: false,
      damage: 1,
      push: 0,
      ignites: true,
      isRanged: true
    },
    priority: ['structure_adjacent', 'hero']
  }
};
