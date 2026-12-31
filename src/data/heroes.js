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
    },
    skill: {
      id: 'swap',
      name: '王者換位',
      cooldown: 2,
      minRange: 1,
      maxRange: 2,
      lineOnly: false,
      targetType: 'ally',
      damage: 0,
      push: 0,
      description: '與距離 2 以內的友軍交換位置，不造成傷害。'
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
    },
    skill: {
      id: 'hook',
      name: '勾槍拉拽',
      cooldown: 2,
      minRange: 2,
      maxRange: 2,
      lineOnly: true,
      targetType: 'enemy',
      damage: 1,
      pull: 1,
      push: 0,
      description: '射程 2 直線，造成 1 點傷害並將目標拉近 1 格。'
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
    },
    skill: {
      id: 'blast',
      name: '爆炎推波',
      cooldown: 3,
      minRange: 1,
      maxRange: 2,
      lineOnly: false,
      targetType: 'tile',
      damage: 1,
      push: 1,
      ignites: true,
      isRanged: true,
      aoeAdjacent: true,
      description: '指定距離 2 內一格，該格與相鄰格敵人受 1 傷並推離中心 1 格，中心格點燃。'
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
    },
    skill: {
      id: 'water_arrow',
      name: '水箭',
      cooldown: 2,
      minRange: 2,
      maxRange: 3,
      lineOnly: false,
      targetType: 'enemy_or_fire',
      damage: 1,
      push: 1,
      extinguishes: true,
      isRanged: true,
      description: '射程 2–3，傷害 1，熄滅目標格火焰並解除燃燒狀態，推擠 1 格。'
    }
  }
};

export const DEFAULT_HERO_IDS = ['lord', 'knight', 'archer'];
export const ALL_HERO_IDS = ['lord', 'knight', 'mage', 'archer'];
