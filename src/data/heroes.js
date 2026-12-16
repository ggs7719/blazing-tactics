/**
 * 英雄職業定義（依據規格書第 5 章）
 * 武器類型：'sword' | 'lance' | 'magic' | 'bow'
 */
export const HERO_DEFS = {
  lord: {
    id: 'lord',
    name: '領主',
    weapon: 'sword',
    weaponLabel: '劍',
    maxHp: 8,
    move: 4,
    shortLabel: '領',
    color: '#2563eb',
    attack: {
      name: '烈焰斬',
      minRange: 1,
      maxRange: 1,
      lineOnly: false,
      damage: 2,
      push: 1,
      ignites: false,
      isRanged: false
    }
  },
  knight: {
    id: 'knight',
    name: '重甲騎士',
    weapon: 'lance',
    weaponLabel: '槍',
    maxHp: 10,
    move: 3,
    shortLabel: '騎',
    color: '#0891b2',
    attack: {
      name: '長槍突刺',
      minRange: 1,
      maxRange: 2,
      lineOnly: true,
      damage: 2,
      push: 1,
      ignites: false,
      isRanged: false
    }
  },
  mage: {
    id: 'mage',
    name: '魔道士',
    weapon: 'magic',
    weaponLabel: '魔',
    maxHp: 6,
    move: 3,
    shortLabel: '魔',
    color: '#9333ea',
    attack: {
      name: '火球',
      minRange: 2,
      maxRange: 3,
      lineOnly: false,
      damage: 2,
      push: 0,
      ignites: true,
      isRanged: true
    }
  },
  archer: {
    id: 'archer',
    name: '弓箭手',
    weapon: 'bow',
    weaponLabel: '弓',
    maxHp: 7,
    move: 4,
    shortLabel: '弓',
    color: '#16a34a',
    attack: {
      name: '狙擊箭',
      minRange: 2,
      maxRange: 3,
      lineOnly: false,
      damage: 2,
      push: 1,
      ignites: false,
      isRanged: true
    }
  }
};

export const DEFAULT_HERO_IDS = ['lord', 'knight', 'archer'];
export const ALL_HERO_IDS = ['lord', 'knight', 'mage', 'archer'];
