import { ALL_HERO_IDS, HERO_DEFS } from '../data/heroes.js';
import { ALL_STAGES } from '../data/maps.js';
import { LOBBY_UPGRADES, RUN_UPGRADES } from '../data/upgrades.js';
import { createSeededRng } from './battleState.js';

export function buildHeroRuntimeFromDef(heroId, permanentUpgrades = {}) {
  const def = HERO_DEFS[heroId];
  const bonusHp = (permanentUpgrades.body_training ?? 0) > 0 ? 1 : 0;
  const maxHp = def.maxHp + bonusHp;
  return {
    defId: heroId,
    hp: maxHp,
    maxHp,
    move: def.move,
    moveTrained: false,
    attack: { ...def.attack },
    skill: { ...def.skill }
  };
}

/**
 * 建立新的一輪（Run）狀態（規格書第 2、8 章）
 */
export function createRunState({
  heroIds = ['lord', 'knight', 'archer'],
  permanentUpgrades = {},
  seed = Math.floor(Math.random() * 0xffffffff)
} = {}) {
  const sacredLevel = permanentUpgrades.sacred_flame ?? 0;
  const initialGuardian = 8 + sacredLevel;
  const roster = heroIds.slice(0, 3).map((id) => buildHeroRuntimeFromDef(id, permanentUpgrades));

  return {
    seed,
    phase: 'STAGE_INTRO', // 'STAGE_INTRO' | 'DEPLOY' | 'BATTLE' | 'UPGRADE_CHOICE' | 'RESULT'
    stageIndex: 0,
    guardian: initialGuardian,
    guardianInitial: initialGuardian,
    roster,
    appliedUpgrades: [],
    rerollAvailable: (permanentUpgrades.upgrade_reroll ?? 0) > 0,
    rerollUsed: false,
    currentUpgradeChoices: [],
    emberEarned: 0,
    perfectStages: 0,
    clearedStages: 0,
    outcome: null, // 'victory' | 'defeat' | 'retreat'
    battleState: null,
    stageGuardianStart: initialGuardian,
    permanentUpgradesSnapshot: { ...permanentUpgrades }
  };
}

/**
 * 過關後處理英雄血量回復與餘燼結算（規格書 2.2 / 2.4）
 */
export function processStageClear(run, battleState) {
  const isBossStage = run.stageIndex === ALL_STAGES.length - 1;
  const perm = run.permanentUpgradesSnapshot ?? {};
  const healAmount = (perm.rest_mastery ?? 0) > 0 ? 3 : 2;
  const perfectBonus = (perm.perfect_bonus ?? 0) > 0 ? 10 : 5;

  run.guardian = battleState.guardian;
  const isPerfect = battleState.guardian >= run.stageGuardianStart;

  run.clearedStages += 1;
  let stageEmber = 10;
  if (isPerfect) {
    run.perfectStages += 1;
    stageEmber += perfectBonus;
  }
  if (isBossStage) {
    stageEmber += 20;
  }
  run.emberEarned += stageEmber;

  // 同步戰後英雄血量：倒下者下一關半血（無條件進位）回歸，存活者回復 2 (或 3) 點
  for (const rHero of run.roster) {
    const bHero = battleState.heroes.find((h) => h.defId === rHero.defId);
    if (!bHero) continue;
    if (!bHero.alive || bHero.hp <= 0) {
      rHero.hp = Math.ceil(rHero.maxHp / 2);
    } else {
      rHero.hp = Math.min(rHero.maxHp, bHero.hp + healAmount);
    }
  }

  run.battleState = null;

  if (isBossStage) {
    run.outcome = 'victory';
    run.phase = 'RESULT';
    return { stageEmber, isPerfect, guardianRestored: 0, finished: true };
  }

  // 難度調整方案 B：過關基礎修復（每過一關守護值回復 1 點，不超過初始上限）
  const beforeRestore = run.guardian;
  run.guardian = Math.min(run.guardianInitial, run.guardian + 1);
  const guardianRestored = run.guardian - beforeRestore;

  run.currentUpgradeChoices = drawUpgradeChoices(run);
  run.phase = 'UPGRADE_CHOICE';
  return { stageEmber, isPerfect, guardianRestored, finished: false };
}

/**
 * 失敗或主動撤退結算（規格書 2.1 / 2.4 / 8.3）
 */
export function finalizeRunFailureOrRetreat(run, isRetreat = false) {
  const perm = run.permanentUpgradesSnapshot ?? {};
  if (isRetreat) {
    const keepRatio = (perm.retreat_guard ?? 0) > 0 ? 0.75 : 0.5;
    run.emberEarned = Math.floor(run.emberEarned * keepRatio);
    run.outcome = 'retreat';
  } else {
    run.outcome = 'defeat';
  }
  run.battleState = null;
  run.phase = 'RESULT';
  return run.emberEarned;
}

/**
 * 依規格書 8.1 從強化池抽取 3 個不重複且合法的強化選項
 */
export function drawUpgradeChoices(run, salt = 0) {
  const rng = createSeededRng((run.seed + run.stageIndex * 997 + salt * 131) >>> 0);
  const deployedIds = new Set(run.roster.map((h) => h.defId));
  const allFullHp = run.roster.every((h) => h.hp >= h.maxHp);
  const allMoveMaxed = run.roster.every((h) => h.moveTrained);

  const eligible = RUN_UPGRADES.filter((u) => {
    if (u.id === 'field_rest' && allFullHp) return false;
    if (u.id === 'move_training' && allMoveMaxed) return false;
    if (!u.repeatable && run.appliedUpgrades.includes(u.id)) return false;
    if (ALL_HERO_IDS.includes(u.scope) && !deployedIds.has(u.scope)) return false;
    return true;
  });

  const pool = [...eligible];
  const picked = [];
  while (picked.length < 3 && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length);
    picked.push(pool.splice(idx, 1)[0]);
  }
  return picked;
}

/**
 * 套用強化三選一選項至 Run 狀態（規格書 8.1）
 */
export function applyRunUpgrade(run, upgradeId, targetHeroDefId = null) {
  if (!run.appliedUpgrades.includes(upgradeId)) {
    run.appliedUpgrades.push(upgradeId);
  }

  const pickTargetHero = () =>
    run.roster.find((h) => h.defId === targetHeroDefId) ??
    run.roster.find((h) => upgradeId !== 'move_training' || !h.moveTrained) ??
    run.roster[0];

  switch (upgradeId) {
    case 'guardian_boost':
      run.guardian += 2;
      break;
    case 'field_rest':
      for (const h of run.roster) {
        h.hp = Math.min(h.maxHp, h.hp + 3);
      }
      break;
    case 'move_training': {
      const h = pickTargetHero();
      if (h && !h.moveTrained) {
        h.move += 1;
        h.moveTrained = true;
      }
      break;
    }
    case 'physique_boost': {
      const h = pickTargetHero();
      if (h) {
        h.maxHp += 2;
        h.hp = Math.min(h.maxHp, h.hp + 2);
      }
      break;
    }
    case 'lord_blade': {
      const h = run.roster.find((x) => x.defId === 'lord');
      if (h) h.attack.damage += 1;
      break;
    }
    case 'lord_step': {
      const h = run.roster.find((x) => x.defId === 'lord');
      if (h) {
        h.skill.maxRange += 1;
        h.skill.cooldown = Math.max(1, h.skill.cooldown - 1);
      }
      break;
    }
    case 'knight_lance': {
      const h = run.roster.find((x) => x.defId === 'knight');
      if (h) h.attack.push += 1;
      break;
    }
    case 'knight_hook': {
      const h = run.roster.find((x) => x.defId === 'knight');
      if (h) {
        h.skill.maxRange += 1;
        h.skill.damage += 1;
      }
      break;
    }
    case 'mage_fireball': {
      const h = run.roster.find((x) => x.defId === 'mage');
      if (h) h.attack.maxRange += 1;
      break;
    }
    case 'mage_blast': {
      const h = run.roster.find((x) => x.defId === 'mage');
      if (h) {
        h.skill.cooldown = Math.max(1, h.skill.cooldown - 1);
        h.skill.push += 1;
      }
      break;
    }
    case 'archer_snipe': {
      const h = run.roster.find((x) => x.defId === 'archer');
      if (h) h.attack.push += 1;
      break;
    }
    case 'water_arrow':
    case 'archer_water': {
      const h = run.roster.find((x) => x.defId === 'archer');
      if (h) {
        h.skill.cooldown = Math.max(1, h.skill.cooldown - 1);
        h.skill.extinguishAdjacent = true;
        h.skill.description =
          '射程 2-4，對目標造成 1 點傷害、推擠 1 格，並撲滅目標格及四方向相鄰格火焰與燃燒狀態。';
      }
      break;
    }
  }

  run.stageIndex += 1;
  run.stageGuardianStart = run.guardian;
  run.currentUpgradeChoices = [];
  run.phase = 'STAGE_INTRO';
}

export function getLobbyUpgradeCost(upgradeId, currentLevel = 0) {
  const def = LOBBY_UPGRADES.find((u) => u.id === upgradeId);
  if (!def || currentLevel >= def.costs.length) return null;
  return def.costs[currentLevel];
}
