/**
 * 強化三選一與大廳永久升級定義（依據規格書第 8 章）
 */
export const RUN_UPGRADES = [
  // 通用強化（4 個）
  {
    id: 'guardian_boost',
    name: '守護加固',
    scope: 'team',
    description: '守護值 +2（可超過初始上限）',
    repeatable: true
  },
  {
    id: 'field_rest',
    name: '戰地休整',
    scope: 'team',
    description: '全隊回復 3 點生命',
    repeatable: true
  },
  {
    id: 'move_training',
    name: '移動訓練',
    scope: 'hero_any',
    description: '指定一位英雄移動 +1（每輪最多 1 次）',
    repeatable: true
  },
  {
    id: 'physique_boost',
    name: '體魄強化',
    scope: 'hero_any',
    description: '指定一位英雄生命上限 +2 並回復 2 點',
    repeatable: true
  },
  // 英雄專屬強化（每位 2 個，共 8 個）
  {
    id: 'lord_blade',
    name: '烈焰精通',
    scope: 'lord',
    description: '領主「烈焰斬」傷害 +1',
    repeatable: false
  },
  {
    id: 'lord_step',
    name: '王者步法',
    scope: 'lord',
    description: '領主「王者換位」射程 +1（距離 3 內）、冷卻 -1（最低 1）',
    repeatable: false
  },
  {
    id: 'knight_lance',
    name: '長槍精通',
    scope: 'knight',
    description: '重甲騎士「長槍突刺」推擠 +1 格',
    repeatable: false
  },
  {
    id: 'knight_hook',
    name: '勾槍精通',
    scope: 'knight',
    description: '重甲騎士「勾槍拉拽」射程 +1（直線 3 格）、傷害 +1',
    repeatable: false
  },
  {
    id: 'mage_fireball',
    name: '火球精通',
    scope: 'mage',
    description: '魔道士「火球」射程 +1（2–4 格）',
    repeatable: false
  },
  {
    id: 'mage_blast',
    name: '爆炎精通',
    scope: 'mage',
    description: '魔道士「爆炎推波」冷卻 -1、推擠 +1 格',
    repeatable: false
  },
  {
    id: 'archer_snipe',
    name: '狙擊精通',
    scope: 'archer',
    description: '弓箭手「狙擊箭」推擠 +1 格',
    repeatable: false
  },
  {
    id: 'archer_water',
    name: '水箭精通',
    scope: 'archer',
    description: '弓箭手「水箭」冷卻 -1，熄滅範圍擴大為目標格＋相鄰格',
    repeatable: false
  }
];

export const LOBBY_UPGRADES = [
  {
    id: 'sacred_flame',
    name: '聖火加護',
    description: '守護值初始 +1（可買 2 次，8→9→10）',
    costs: [30, 60]
  },
  {
    id: 'body_training',
    name: '體魄訓練',
    description: '所有英雄生命上限 +1',
    costs: [40]
  },
  {
    id: 'rest_mastery',
    name: '休整精進',
    description: '過關全隊回復由 2 變 3',
    costs: [35]
  },
  {
    id: 'upgrade_reroll',
    name: '強化重抽',
    description: '每輪可重抽一次強化三選一',
    costs: [50]
  },
  {
    id: 'perfect_bonus',
    name: '完美獎勵',
    description: '完美防守額外餘燼由 +5 變 +10',
    costs: [40]
  },
  {
    id: 'retreat_guard',
    name: '撤退保障',
    description: '撤退保留餘燼由一半變四分之三',
    costs: [30]
  }
];

export const COMING_SOON_HEROES = [
  { name: '神官', note: '即將推出（大廳解鎖預告）' },
  { name: '斧戰士', note: '即將推出（大廳解鎖預告）' }
];
