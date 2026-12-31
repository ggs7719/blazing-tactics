import { DEFAULT_HERO_IDS, HERO_DEFS } from '../data/heroes.js';
import { ENEMY_DEFS } from '../data/enemies.js';
import { STAGE_1, TERRAIN, TERRAIN_INFO, parseMapGrid } from '../data/maps.js';
import {
  DIRECTIONS,
  calculateCombatPreviewNumbers,
  getPushDirection,
  isInBounds
} from './combatMath.js';
import {
  computeSingleEnemyIntent,
  getEnemyLockedAttackTiles
} from './enemyAi.js';
import {
  extinguishTile,
  igniteTile,
  resolveFirePhaseSync,
  stepFireBurnDamage,
  stepFireExtinguish,
  stepFireGuardianCheck,
  stepFireSpread
} from './fire.js';
import {
  getAttackableTargets,
  getReachableTiles,
  getStructureAt,
  getTile,
  getUnitAt,
  isWithinAttackRange
} from './pathfinding.js';
import { simulatePush } from './push.js';

/**
 * 確定性亂數產生器（Mulberry32，規格書 10.2）
 */
export function createSeededRng(seed) {
  let t = seed >>> 0;
  return function nextRandom() {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function makeHeroInstance(heroOrId, pos) {
  const isRuntime = typeof heroOrId === 'object' && heroOrId !== null;
  const heroId = isRuntime ? heroOrId.defId : heroOrId;
  const def = HERO_DEFS[heroId];
  const maxHp = isRuntime ? heroOrId.maxHp : def.maxHp;
  const hp = isRuntime ? heroOrId.hp : def.maxHp;
  const move = isRuntime ? heroOrId.move : def.move;
  const attack = isRuntime ? { ...heroOrId.attack } : { ...def.attack };
  const skill = isRuntime && heroOrId.skill ? { ...heroOrId.skill } : { ...def.skill };

  return {
    id: `hero_${heroId}`,
    defId: heroId,
    faction: 'hero',
    name: def.name,
    shortLabel: def.shortLabel,
    weapon: def.weapon,
    weaponLabel: def.weaponLabel,
    color: def.color,
    hp,
    maxHp,
    move,
    attack,
    skill,
    skillCooldown: 0,
    x: pos.x,
    y: pos.y,
    alive: hp > 0,
    hasMoved: false,
    hasActed: false,
    movedFrom: null,
    burningTicks: 0
  };
}

function makeEnemyInstance(enemyType, pos, seqId, intentOrder) {
  const def = ENEMY_DEFS[enemyType];
  return {
    id: `enemy_${seqId}_${enemyType}`,
    defId: enemyType,
    faction: 'enemy',
    isBoss: Boolean(def.isBoss),
    name: def.name,
    shortLabel: def.shortLabel,
    weapon: def.weapon,
    weaponLabel: def.weaponLabel,
    color: def.color,
    hp: def.maxHp,
    maxHp: def.maxHp,
    move: def.move,
    baseMove: def.move,
    attack: { ...def.attack },
    sweepAttack: def.sweepAttack ? { ...def.sweepAttack } : null,
    activeAttack: { ...def.attack },
    priority: [...def.priority],
    x: pos.x,
    y: pos.y,
    alive: true,
    intentOrder,
    intentCount: 0,
    isSweep: false,
    lockedOffsets: [],
    lockedOffset: null,
    lockedDir: null,
    targetKind: null,
    targetName: null,
    burningTicks: 0
  };
}

export function createBattleState({
  stage = STAGE_1,
  heroIds = DEFAULT_HERO_IDS,
  heroRoster = null,
  guardian = null,
  seed = Math.floor(Math.random() * 0xffffffff)
} = {}) {
  const rng = createSeededRng(seed);
  const map = parseMapGrid(stage.gridRows);

  const sourceRoster = heroRoster ? heroRoster.slice(0, 3) : heroIds.slice(0, 3);
  const heroes = sourceRoster.map((h, idx) => makeHeroInstance(h, map.deployPositions[idx]));

  const enemies = [];
  let seq = 1;

  // 若為第 5 關 Boss 關，生成指揮官卡爾斯
  if (stage.hasBoss && map.bossPosition) {
    enemies.push(makeEnemyInstance('karls', map.bossPosition, seq, seq));
    seq++;
  }

  // 固定敵人（由上至下、由左至右對應 fixedEnemies）
  stage.fixedEnemies.forEach((enemyType, idx) => {
    const pos = map.fixedEnemyPositions[idx];
    if (pos) {
      enemies.push(makeEnemyInstance(enemyType, pos, seq, seq));
      seq++;
    }
  });

  // 隨機候選格抽樣（規格書 10.2：同種子結果一致）
  const randomPool = [...map.randomEnemyCandidates];
  const randomList = stage.randomEnemies ?? [];
  randomList.slice(0, randomPool.length).forEach((enemyType) => {
    const pickIdx = Math.floor(rng() * randomPool.length);
    const pos = randomPool.splice(pickIdx, 1)[0];
    const unit = makeEnemyInstance(enemyType, pos, seq, seq);
    unit.isRandomSpawn = true;
    enemies.push(unit);
    seq++;
  });

  const guardianVal = guardian ?? stage.guardianInitial;
  const state = {
    seed,
    stage,
    map,
    turn: 1,
    phase: 'PLAYER_TURN',
    guardian: guardianVal,
    guardianMax: Math.max(stage.guardianInitial, guardianVal),
    heroes,
    enemies,
    nextEnemySeq: seq,
    pendingReinforcements: (stage.reinforcements ?? []).map((r) => ({ ...r })),
    lastTurnReinforcements: [],
    initialMoveRecords: [],
    selectedHeroId: null,
    actionMode: 'move', // 'move' | 'attack' | 'skill'
    pendingPreview: null,
    result: null,
    logs: []
  };

  // 第一回合由我方先行動：敵人留於初始（含隨機）站位，不於開局搶先移動
  state.enemies.forEach((enemy, idx) => {
    enemy.intentOrder = idx + 1;
  });
  return state;
}

/**
 * 部署階段交換兩位英雄在部署區 D 的站位（規格書 2.1）
 */
export function swapDeployHeroes(state, heroIdA, heroIdB) {
  const a = state.heroes.find((h) => h.id === heroIdA);
  const b = state.heroes.find((h) => h.id === heroIdB);
  if (!a || !b || a.id === b.id) return false;
  const ax = a.x;
  const ay = a.y;
  a.x = b.x;
  a.y = b.y;
  b.x = ax;
  b.y = ay;
  return true;
}

/**
 * 檢查勝負條件（規格書 2.3 / 2.4 / 3.7：達成當下立即結算）
 */
export function checkBattleOutcome(state) {
  if (state.result) return state.result;

  if (state.guardian <= 0) {
    state.guardian = 0;
    state.result = { status: 'defeat', reason: '守護值歸零，防線失守！' };
    state.phase = 'BATTLE_OVER';
    return state.result;
  }

  if (state.heroes.every((h) => !h.alive)) {
    state.result = { status: 'defeat', reason: '3 位英雄全數倒下！' };
    state.phase = 'BATTLE_OVER';
    return state.result;
  }

  if (state.stage.hasBoss) {
    const boss = state.enemies.find((e) => e.isBoss);
    if (boss && !boss.alive) {
      state.result = {
        status: 'victory',
        reason: '已擊敗指揮官卡爾斯，聖火祭壇守衛成功！'
      };
      state.phase = 'BATTLE_OVER';
      return state.result;
    }
  } else if (state.enemies.every((e) => !e.alive)) {
    state.result = {
      status: 'victory',
      reason: '已提前殲滅場上全部敵人（無須等待後續增援）！'
    };
    state.phase = 'BATTLE_OVER';
    return state.result;
  }

  return null;
}

/**
 * 階段 1：敵人意圖階段（含增援登場）
 */
export function runEnemyIntentPhase(state) {
  if (state.result) return [];
  state.phase = 'ENEMY_INTENT';

  // 檢查本回合增援（規格書 3.2 / 6.2）
  state.lastTurnReinforcements = [];
  const arriving = state.pendingReinforcements.filter((r) => r.turn === state.turn);
  state.pendingReinforcements = state.pendingReinforcements.filter((r) => r.turn !== state.turn);

  for (const rein of arriving) {
    const spawnBase =
      state.map.spawnPositions[rein.spawnIndex ?? 0] ?? state.map.spawnPositions[0];
    if (!spawnBase) continue;
    const spawnPos = findNearestFreeTile(state, spawnBase);
    if (spawnPos) {
      const order = state.enemies.filter((e) => e.alive).length + 1;
      const unit = makeEnemyInstance(rein.type, spawnPos, state.nextEnemySeq++, order);
      unit.spawnedFrom = { x: spawnPos.x, y: spawnPos.y };
      const tile = getTile(state, spawnPos.x, spawnPos.y);
      if (tile && tile.burningTicks > 0) {
        unit.burningTicks = 2;
      }
      state.enemies.push(unit);
    }
  }

  // 重新編號存活敵人並計算意圖
  const moveRecords = [];
  const aliveEnemies = state.enemies.filter((e) => e.alive);
  aliveEnemies.forEach((enemy, idx) => {
    enemy.intentOrder = idx + 1;
    enemy.intentCount = (enemy.intentCount ?? 0) + 1;
    const from = { x: enemy.x, y: enemy.y };
    const intent = computeSingleEnemyIntent(state, enemy);
    if (intent) {
      enemy.x = intent.moveTo.x;
      enemy.y = intent.moveTo.y;
      enemy.lockedOffsets = intent.lockedOffsets ?? [];
      enemy.lockedOffset = intent.lockedOffset;
      enemy.lockedDir = intent.lockedDir;
      enemy.isSweep = Boolean(intent.isSweep);
      enemy.activeAttack = intent.activeAttack ?? enemy.attack;
      enemy.targetKind = intent.targetKind;
      enemy.targetName = intent.targetName;

      // 燃燒中單位走進森林格會點燃森林（規格書 4.3）
      const destTile = getTile(state, enemy.x, enemy.y);
      if (destTile?.terrain === TERRAIN.RIVER && enemy.burningTicks > 0) {
        enemy.burningTicks = 0;
      } else if (destTile?.terrain === TERRAIN.FOREST && enemy.burningTicks > 0) {
        igniteTile(state, enemy.x, enemy.y);
      }

      if (from.x !== enemy.x || from.y !== enemy.y) {
        moveRecords.push({ enemyId: enemy.id, from, to: { x: enemy.x, y: enemy.y } });
      }
    }

    if (enemy.spawnedFrom) {
      const movedText =
        enemy.x !== enemy.spawnedFrom.x || enemy.y !== enemy.spawnedFrom.y
          ? `並移動至 (${enemy.x},${enemy.y})`
          : '';
      state.lastTurnReinforcements.push({ name: enemy.name, x: enemy.x, y: enemy.y });
      state.logs.push(
        `第 ${state.turn} 回合增援：${enemy.name} 登場於 (${enemy.spawnedFrom.x},${enemy.spawnedFrom.y})${movedText}`
      );
      delete enemy.spawnedFrom;
    }
  });

  // 進入玩家階段：技能冷卻 -1（規格書 5.1）
  state.phase = 'PLAYER_TURN';
  for (const h of state.heroes) {
    h.hasMoved = false;
    h.hasActed = false;
    h.waited = false;
    h.movedFrom = null;
    if (h.skillCooldown > 0) {
      h.skillCooldown = Math.max(0, h.skillCooldown - 1);
    }
  }
  state.selectedHeroId = null;
  state.actionMode = 'move';
  state.pendingPreview = null;
  return moveRecords;
}

function findNearestFreeTile(state, origin) {
  if (!getUnitAt(state, origin.x, origin.y)) return origin;
  const visited = new Set([`${origin.x},${origin.y}`]);
  const queue = [origin];
  while (queue.length > 0) {
    const cur = queue.shift();
    for (const d of DIRECTIONS) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      const key = `${nx},${ny}`;
      if (visited.has(key)) continue;
      visited.add(key);
      const tile = getTile(state, nx, ny);
      if (!tile || !TERRAIN_INFO[tile.terrain].passable) continue;
      if (!getUnitAt(state, nx, ny)) return { x: nx, y: ny };
      queue.push({ x: nx, y: ny });
    }
  }
  return null;
}

export function selectHero(state, heroId, mode = null) {
  if (state.phase !== 'PLAYER_TURN' || state.result) return;
  const hero = state.heroes.find((h) => h.id === heroId && h.alive);
  if (!hero) {
    state.selectedHeroId = null;
    state.pendingPreview = null;
    state.actionMode = 'move';
    return;
  }
  state.selectedHeroId = heroId;
  state.pendingPreview = null;
  if (mode) {
    state.actionMode = mode;
  } else {
    state.actionMode = hero.hasMoved ? 'attack' : 'move';
  }
}

export function setActionMode(state, mode) {
  if (state.phase !== 'PLAYER_TURN' || state.result) return;
  state.actionMode = mode;
  state.pendingPreview = null;
}

export function moveHero(state, heroId, targetPos) {
  if (state.phase !== 'PLAYER_TURN' || state.result) return false;
  const hero = state.heroes.find((h) => h.id === heroId && h.alive);
  if (!hero || hero.hasMoved) return false;

  const reachable = getReachableTiles(state, hero);
  const canReach = reachable.some((p) => p.x === targetPos.x && p.y === targetPos.y);
  if (!canReach) return false;

  hero.movedFrom = hero.hasActed ? null : { x: hero.x, y: hero.y, burningTicks: hero.burningTicks };
  hero.x = targetPos.x;
  hero.y = targetPos.y;
  hero.hasMoved = true;
  state.pendingPreview = null;

  // 走進河川解除燃燒；燃燒中走進森林點燃森林；走進燃燒格獲得燃燒（規格書 4.3 / 4.4）
  const destTile = getTile(state, hero.x, hero.y);
  if (destTile?.terrain === TERRAIN.RIVER && hero.burningTicks > 0) {
    hero.burningTicks = 0;
    state.logs.push(`${hero.name} 踏入河川，身上的火焰熄滅了！`);
  } else if (destTile?.terrain === TERRAIN.FOREST && hero.burningTicks > 0) {
    igniteTile(state, hero.x, hero.y);
    state.logs.push(`${hero.name} 身帶火焰進入森林，森林起火了！`);
  } else if ((destTile?.burningTicks ?? 0) > 0) {
    hero.burningTicks = 2;
  }

  if (hero.hasActed) {
    state.selectedHeroId = null;
  } else {
    state.actionMode = 'attack';
  }
  return true;
}

/**
 * 行動前取消移動回到原位（規格書 3.3）
 */
export function cancelHeroMove(state, heroId) {
  if (state.phase !== 'PLAYER_TURN' || state.result) return false;
  const hero = state.heroes.find((h) => h.id === heroId && h.alive);
  if (!hero || !hero.hasMoved || hero.hasActed || !hero.movedFrom) return false;

  hero.x = hero.movedFrom.x;
  hero.y = hero.movedFrom.y;
  if (typeof hero.movedFrom.burningTicks === 'number') {
    hero.burningTicks = hero.movedFrom.burningTicks;
  }
  hero.movedFrom = null;
  hero.hasMoved = false;
  state.actionMode = 'move';
  state.pendingPreview = null;
  return true;
}

export function waitHero(state, heroId) {
  if (state.phase !== 'PLAYER_TURN' || state.result) return false;
  const hero = state.heroes.find((h) => h.id === heroId && h.alive);
  if (!hero || (hero.hasMoved && hero.hasActed)) return false;

  hero.hasMoved = true;
  hero.hasActed = true;
  hero.waited = true;
  hero.movedFrom = null;
  state.selectedHeroId = null;
  state.pendingPreview = null;
  return true;
}

/**
 * 取得英雄主動技能的可選目標座標（規格書第 5 章）
 */
export function getSkillTargetPositions(state, hero) {
  if (!hero || !hero.alive || hero.hasActed || hero.skillCooldown > 0 || !hero.skill) return [];
  const sk = hero.skill;
  const positions = [];

  if (sk.id === 'swap') {
    for (const ally of state.heroes) {
      if (!ally.alive || ally.id === hero.id) continue;
      if (isWithinAttackRange(sk, hero, ally)) {
        positions.push({ x: ally.x, y: ally.y, unit: ally });
      }
    }
    return positions;
  }

  if (sk.id === 'hook') {
    for (const enemy of state.enemies) {
      if (!enemy.alive) continue;
      if (isWithinAttackRange(sk, hero, enemy)) {
        positions.push({ x: enemy.x, y: enemy.y, unit: enemy });
      }
    }
    return positions;
  }

  if (sk.id === 'blast') {
    for (let y = 1; y <= state.map.height; y++) {
      for (let x = 1; x <= state.map.width; x++) {
        if (isWithinAttackRange(sk, hero, { x, y })) {
          positions.push({ x, y, unit: getUnitAt(state, x, y) });
        }
      }
    }
    return positions;
  }

  if (sk.id === 'water_arrow') {
    for (let y = 1; y <= state.map.height; y++) {
      for (let x = 1; x <= state.map.width; x++) {
        if (!isWithinAttackRange(sk, hero, { x, y })) continue;
        const unit = getUnitAt(state, x, y);
        const tile = getTile(state, x, y);
        const isEnemy = unit && unit.faction === 'enemy';
        const isBurning = (tile?.burningTicks ?? 0) > 0 || (unit?.burningTicks ?? 0) > 0;
        if (isEnemy || isBurning) {
          positions.push({ x, y, unit });
        }
      }
    }
    return positions;
  }

  return positions;
}

/**
 * 預覽英雄普通攻擊或主動技能
 */
export function previewAttack(state, attackerId, targetPos, useSkill = false) {
  const attacker = state.heroes.find((h) => h.id === attackerId && h.alive);
  if (!attacker || attacker.hasActed) return null;

  if (useSkill) {
    return previewHeroSkill(state, attacker, targetPos);
  }

  const targets = getAttackableTargets(state, attacker);
  const match = targets.find((t) => t.x === targetPos.x && t.y === targetPos.y);
  if (!match) return null;

  const targetUnit = match.unit;
  const targetTile = getTile(state, targetUnit.x, targetUnit.y);
  const numbers = calculateCombatPreviewNumbers(attacker, targetUnit, targetTile);
  const pushDir = numbers.pushDistance > 0 ? getPushDirection(attacker, targetUnit) : null;
  const lethalByAttack = targetUnit.hp - numbers.damage <= 0;
  const pushSim =
    !lethalByAttack && pushDir
      ? simulatePush(state, targetUnit.id, pushDir, numbers.pushDistance)
      : null;

  const collisionDmg =
    pushSim?.collisionDamages
      .filter((d) => d.unitId === targetUnit.id)
      .reduce((sum, d) => sum + d.amount, 0) ?? 0;
  const totalTargetDamage = numbers.damage + collisionDmg;
  const targetWillDie = lethalByAttack || targetUnit.hp - totalTargetDamage <= 0;

  let newEnemyIntentTiles = [];
  if (targetUnit.faction === 'enemy' && !targetWillDie && pushSim) {
    newEnemyIntentTiles = getEnemyLockedAttackTiles(
      targetUnit,
      state.map.width,
      state.map.height,
      pushSim.to
    );
  }

  const preview = {
    isSkill: false,
    attackerId: attacker.id,
    targetId: targetUnit.id,
    targetPos: { x: targetUnit.x, y: targetUnit.y },
    damage: numbers.damage,
    triangle: numbers.triangle,
    forestCoverMod: numbers.forestCoverMod,
    ignites: Boolean(attacker.attack.ignites),
    igniteTicks: TERRAIN_INFO[targetTile.terrain]?.flammable ? TERRAIN_INFO[targetTile.terrain].burnTicks : 0,
    targetTileLabel: TERRAIN_INFO[targetTile.terrain]?.label ?? '地面',
    pushDistance: numbers.pushDistance,
    pushDir,
    pushSim,
    totalTargetDamage,
    lethalByAttack,
    targetWillDie,
    newEnemyIntentTiles
  };

  state.pendingPreview = preview;
  return preview;
}

function previewHeroSkill(state, attacker, targetPos) {
  if (attacker.skillCooldown > 0 || !attacker.skill) return null;
  const validTargets = getSkillTargetPositions(state, attacker);
  if (!validTargets.some((t) => t.x === targetPos.x && t.y === targetPos.y)) return null;

  const sk = attacker.skill;

  if (sk.id === 'swap') {
    const ally = getUnitAt(state, targetPos.x, targetPos.y);
    if (!ally || ally.faction !== 'hero') return null;
    const preview = {
      isSkill: true,
      skillId: sk.id,
      skillName: sk.name,
      attackerId: attacker.id,
      targetId: ally.id,
      targetPos: { x: ally.x, y: ally.y },
      damage: 0,
      triangle: { advantage: 'neutral', damageMod: 0, pushMod: 0 },
      forestCoverMod: 0,
      pushDistance: 0,
      pushDir: null,
      pushSim: null,
      totalTargetDamage: 0,
      targetWillDie: false,
      newEnemyIntentTiles: []
    };
    state.pendingPreview = preview;
    return preview;
  }

  if (sk.id === 'hook') {
    const enemy = getUnitAt(state, targetPos.x, targetPos.y);
    if (!enemy || enemy.faction !== 'enemy') return null;
    const pullDir = getPushDirection(enemy, attacker); // 拉近方向＝指向騎士
    const lethalBySkill = enemy.hp - sk.damage <= 0;
    const pushSim = !lethalBySkill ? simulatePush(state, enemy.id, pullDir, sk.pull ?? 1) : null;
    const colDmg =
      pushSim?.collisionDamages
        .filter((d) => d.unitId === enemy.id)
        .reduce((s, d) => s + d.amount, 0) ?? 0;
    const totalTargetDamage = sk.damage + colDmg;
    const targetWillDie = lethalBySkill || enemy.hp - totalTargetDamage <= 0;
    const newEnemyIntentTiles =
      !targetWillDie && pushSim
        ? getEnemyLockedAttackTiles(enemy, state.map.width, state.map.height, pushSim.to)
        : [];

    const preview = {
      isSkill: true,
      skillId: sk.id,
      skillName: sk.name,
      attackerId: attacker.id,
      targetId: enemy.id,
      targetPos: { x: enemy.x, y: enemy.y },
      damage: sk.damage,
      triangle: { advantage: 'neutral', damageMod: 0, pushMod: 0 },
      forestCoverMod: 0,
      pushDistance: sk.pull ?? 1,
      pushDir: pullDir,
      pushSim,
      totalTargetDamage,
      lethalByAttack: lethalBySkill,
      targetWillDie,
      newEnemyIntentTiles
    };
    state.pendingPreview = preview;
    return preview;
  }

  if (sk.id === 'blast') {
    const aoeTiles = [{ x: targetPos.x, y: targetPos.y }];
    for (const d of DIRECTIONS) {
      const nx = targetPos.x + d.dx;
      const ny = targetPos.y + d.dy;
      if (isInBounds(nx, ny, state.map.width, state.map.height)) {
        aoeTiles.push({ x: nx, y: ny });
      }
    }
    const affectedEnemies = [];
    for (const pos of aoeTiles) {
      const u = getUnitAt(state, pos.x, pos.y);
      if (u && u.faction === 'enemy') {
        const isCenter = pos.x === targetPos.x && pos.y === targetPos.y;
        const pDir = isCenter ? null : getPushDirection(targetPos, pos);
        const pSim = pDir ? simulatePush(state, u.id, pDir, sk.push) : null;
        affectedEnemies.push({ enemy: u, pushSim: pSim, damage: sk.damage });
      }
    }
    const preview = {
      isSkill: true,
      skillId: sk.id,
      skillName: sk.name,
      attackerId: attacker.id,
      targetId: affectedEnemies[0]?.enemy.id ?? null,
      targetPos: { x: targetPos.x, y: targetPos.y },
      aoeTiles,
      affectedEnemies,
      damage: sk.damage,
      triangle: { advantage: 'neutral', damageMod: 0, pushMod: 0 },
      forestCoverMod: 0,
      pushDistance: sk.push,
      pushDir: null,
      pushSim: null,
      totalTargetDamage: affectedEnemies.length > 0 ? sk.damage : 0,
      targetWillDie: false,
      newEnemyIntentTiles: []
    };
    state.pendingPreview = preview;
    return preview;
  }

  if (sk.id === 'water_arrow') {
    const targetUnit = getUnitAt(state, targetPos.x, targetPos.y);
    const targetEnemy = targetUnit?.faction === 'enemy' ? targetUnit : null;
    const pushDir = targetEnemy ? getPushDirection(attacker, targetEnemy) : null;
    const lethalBySkill = targetEnemy ? targetEnemy.hp - sk.damage <= 0 : false;
    const pushSim =
      targetEnemy && !lethalBySkill && pushDir
        ? simulatePush(state, targetEnemy.id, pushDir, sk.push)
        : null;
    const colDmg =
      pushSim?.collisionDamages
        .filter((d) => d.unitId === targetEnemy.id)
        .reduce((s, d) => s + d.amount, 0) ?? 0;
    const dmg = targetEnemy ? sk.damage : 0;
    const totalTargetDamage = dmg + colDmg;
    const targetWillDie = targetEnemy ? targetEnemy.hp - totalTargetDamage <= 0 : false;
    const newEnemyIntentTiles =
      targetEnemy && !targetWillDie && pushSim
        ? getEnemyLockedAttackTiles(targetEnemy, state.map.width, state.map.height, pushSim.to)
        : [];

    const preview = {
      isSkill: true,
      skillId: sk.id,
      skillName: sk.name,
      attackerId: attacker.id,
      targetId: targetEnemy?.id ?? null,
      targetPos: { x: targetPos.x, y: targetPos.y },
      damage: dmg,
      triangle: { advantage: 'neutral', damageMod: 0, pushMod: 0 },
      forestCoverMod: 0,
      extinguishes: true,
      pushDistance: targetEnemy ? sk.push : 0,
      pushDir,
      pushSim,
      totalTargetDamage,
      lethalByAttack: lethalBySkill,
      targetWillDie,
      newEnemyIntentTiles
    };
    state.pendingPreview = preview;
    return preview;
  }

  return null;
}

export function applyDamageToUnit(state, unitId, amount) {
  const unit =
    state.heroes.find((h) => h.id === unitId && h.alive) ??
    state.enemies.find((e) => e.id === unitId && e.alive);
  if (!unit) return;

  unit.hp = Math.max(0, unit.hp - amount);
  if (unit.hp === 0) {
    unit.alive = false;
    if (unit.faction === 'enemy') {
      unit.lockedOffsets = [];
      unit.lockedOffset = null;
      unit.lockedDir = null;
    }
    state.logs.push(`${unit.name} 倒下！`);
  }
}

export function executeAttack(state, attackerId, targetPos, useSkill = false) {
  if (state.phase !== 'PLAYER_TURN' || state.result) return null;
  const preview = previewAttack(state, attackerId, targetPos, useSkill);
  if (!preview) return null;

  const attacker = state.heroes.find((h) => h.id === attackerId);
  const events = [];

  if (preview.isSkill) {
    attacker.skillCooldown = attacker.skill.cooldown;

    if (preview.skillId === 'swap') {
      const ally = state.heroes.find((h) => h.id === preview.targetId);
      const ax = attacker.x;
      const ay = attacker.y;
      attacker.x = ally.x;
      attacker.y = ally.y;
      ally.x = ax;
      ally.y = ay;
      events.push({ type: 'swap', x: attacker.x, y: attacker.y });
      state.logs.push(`${attacker.name} 使用「${preview.skillName}」與 ${ally.name} 交換位置`);
    } else if (preview.skillId === 'blast') {
      if (igniteTile(state, targetPos.x, targetPos.y)) {
        events.push({ type: 'ignite', x: targetPos.x, y: targetPos.y });
      }
      for (const item of preview.affectedEnemies) {
        const target = item.enemy;
        applyDamageToUnit(state, target.id, item.damage);
        events.push({ type: 'damage', x: target.x, y: target.y, amount: item.damage, unitId: target.id });
        if (target.alive && item.pushSim) {
          target.x = item.pushSim.to.x;
          target.y = item.pushSim.to.y;
          if (item.pushSim.extinguished) target.burningTicks = 0;
          if (item.pushSim.ignited) target.burningTicks = 2;
          for (const cd of item.pushSim.collisionDamages) {
            applyDamageToUnit(state, cd.unitId, cd.amount);
            const u = getUnitById(state, cd.unitId);
            if (u) events.push({ type: 'collision', x: u.x, y: u.y, amount: cd.amount, unitId: u.id });
          }
        }
      }
      state.logs.push(`${attacker.name} 使用「${preview.skillName}」引爆 (${targetPos.x},${targetPos.y})`);
    } else if (preview.skillId === 'water_arrow') {
      if (extinguishTile(state, targetPos.x, targetPos.y)) {
        events.push({ type: 'extinguish', x: targetPos.x, y: targetPos.y });
      }
      if (attacker.skill.extinguishAdjacent) {
        for (const d of DIRECTIONS) {
          const nx = targetPos.x + d.dx;
          const ny = targetPos.y + d.dy;
          if (extinguishTile(state, nx, ny)) {
            events.push({ type: 'extinguish', x: nx, y: ny });
          }
        }
      }
      if (preview.targetId) {
        const target = state.enemies.find((e) => e.id === preview.targetId);
        applyDamageToUnit(state, target.id, preview.damage);
        events.push({ type: 'damage', x: target.x, y: target.y, amount: preview.damage, unitId: target.id });
        if (target.alive && preview.pushSim) {
          target.x = preview.pushSim.to.x;
          target.y = preview.pushSim.to.y;
          for (const cd of preview.pushSim.collisionDamages) {
            applyDamageToUnit(state, cd.unitId, cd.amount);
            const u = getUnitById(state, cd.unitId);
            if (u) events.push({ type: 'collision', x: u.x, y: u.y, amount: cd.amount, unitId: u.id });
          }
        }
      }
      state.logs.push(`${attacker.name} 使用「${preview.skillName}」射向 (${targetPos.x},${targetPos.y})`);
    } else if (preview.skillId === 'hook') {
      const target = state.enemies.find((e) => e.id === preview.targetId);
      applyDamageToUnit(state, target.id, preview.damage);
      events.push({ type: 'damage', x: target.x, y: target.y, amount: preview.damage, unitId: target.id });
      if (target.alive && preview.pushSim) {
        target.x = preview.pushSim.to.x;
        target.y = preview.pushSim.to.y;
        if (preview.pushSim.extinguished) target.burningTicks = 0;
        if (preview.pushSim.ignited) target.burningTicks = 2;
        for (const cd of preview.pushSim.collisionDamages) {
          applyDamageToUnit(state, cd.unitId, cd.amount);
          const u = getUnitById(state, cd.unitId);
          if (u) events.push({ type: 'collision', x: u.x, y: u.y, amount: cd.amount, unitId: u.id });
        }
      }
      state.logs.push(`${attacker.name} 使用「${preview.skillName}」拉近 ${target.name}`);
    }
  } else {
    const target = state.enemies.find((e) => e.id === preview.targetId);

    // 1. 基礎傷害
    applyDamageToUnit(state, target.id, preview.damage);
    events.push({ type: 'damage', x: target.x, y: target.y, amount: preview.damage, unitId: target.id });
    state.logs.push(`${attacker.name} 使用「${attacker.attack.name}」對 ${target.name} 造成 ${preview.damage} 點傷害`);

    // 2. 點燃（魔道士火球）
    if (preview.ignites) {
      if (igniteTile(state, targetPos.x, targetPos.y)) {
        events.push({ type: 'ignite', x: targetPos.x, y: targetPos.y });
        state.logs.push(`${attacker.name} 點燃了 (${targetPos.x},${targetPos.y})（持續 ${preview.igniteTicks} 回合）`);
      }
      if (target.alive) {
        target.burningTicks = 2;
      }
    }

    // 3. 若目標仍存活且有推擠，執行推擠與撞擊傷害
    if (target.alive && preview.pushSim) {
      const sim = preview.pushSim;
      target.x = sim.to.x;
      target.y = sim.to.y;
      if (sim.moved) {
        events.push({ type: 'push', x: sim.to.x, y: sim.to.y, unitId: target.id });
      }

      if (sim.extinguished) target.burningTicks = 0;
      if (sim.ignited) target.burningTicks = 2;

      for (const cd of sim.collisionDamages) {
        applyDamageToUnit(state, cd.unitId, cd.amount);
        const u = getUnitById(state, cd.unitId);
        if (u) {
          events.push({ type: 'collision', x: u.x, y: u.y, amount: cd.amount, unitId: u.id });
          state.logs.push(`${u.name} 受撞擊傷害 ${cd.amount} 點`);
        }
      }
    }
  }

  attacker.hasActed = true;
  attacker.movedFrom = null;
  state.selectedHeroId = attacker.hasMoved ? null : attacker.id;
  state.pendingPreview = null;

  checkBattleOutcome(state);
  return events;
}

function getUnitById(state, unitId) {
  return (
    state.enemies.find((e) => e.id === unitId) ??
    state.heroes.find((h) => h.id === unitId) ??
    null
  );
}

/**
 * 開始敵人執行階段，回傳依序行動的敵人 ID 清單
 */
export function beginEnemyExecutePhase(state) {
  if (state.phase !== 'PLAYER_TURN' || state.result) return [];
  state.phase = 'ENEMY_EXECUTE';
  state.selectedHeroId = null;
  state.pendingPreview = null;

  return [...state.enemies]
    .filter((e) => e.alive)
    .sort((a, b) => a.intentOrder - b.intentOrder)
    .map((e) => e.id);
}

/**
 * 執行單一敵人的鎖定攻擊（支援卡爾斯 3 格橫掃與點燃）
 */
export function executeSingleEnemyAction(state, enemyId) {
  const events = [];
  if (state.result) return events;

  const enemy = state.enemies.find((e) => e.id === enemyId && e.alive);
  if (!enemy) return events;

  const lockedTiles = getEnemyLockedAttackTiles(enemy, state.map.width, state.map.height);
  if (lockedTiles.length === 0) return events;

  for (const tileAttack of lockedTiles) {
    if (tileAttack.ignites) {
      if (igniteTile(state, tileAttack.x, tileAttack.y)) {
        events.push({ type: 'ignite', x: tileAttack.x, y: tileAttack.y });
      }
    }

    const structure = getStructureAt(state, tileAttack.x, tileAttack.y);
    if (structure) {
      state.guardian = Math.max(0, state.guardian - 1);
      events.push({ type: 'guardian', x: tileAttack.x, y: tileAttack.y, amount: 1 });
      state.logs.push(`${enemy.name} 擊中${structure.name}，守護值 -1（剩餘 ${state.guardian}）`);
      if (checkBattleOutcome(state)) return events;
      continue;
    }

    const victim = getUnitAt(state, tileAttack.x, tileAttack.y);
    if (victim) {
      const victimTile = getTile(state, victim.x, victim.y);
      const atkProxy = { ...enemy, attack: enemy.activeAttack ?? enemy.attack };
      const numbers = calculateCombatPreviewNumbers(atkProxy, victim, victimTile);
      applyDamageToUnit(state, victim.id, numbers.damage);
      events.push({ type: 'damage', x: victim.x, y: victim.y, amount: numbers.damage, unitId: victim.id });
      state.logs.push(`${enemy.name} 攻擊 ${victim.name} 造成 ${numbers.damage} 點傷害`);

      if (tileAttack.ignites && victim.alive) {
        victim.burningTicks = 2;
      }

      if (victim.alive && tileAttack.push > 0 && tileAttack.dir) {
        const sim = simulatePush(state, victim.id, tileAttack.dir, tileAttack.push);
        victim.x = sim.to.x;
        victim.y = sim.to.y;
        if (sim.extinguished) victim.burningTicks = 0;
        if (sim.ignited) victim.burningTicks = 2;
        if (sim.moved) {
          events.push({ type: 'push', x: sim.to.x, y: sim.to.y, unitId: victim.id });
        }
        for (const cd of sim.collisionDamages) {
          applyDamageToUnit(state, cd.unitId, cd.amount);
          const u = getUnitById(state, cd.unitId);
          if (u) events.push({ type: 'collision', x: u.x, y: u.y, amount: cd.amount, unitId: u.id });
        }
      }

      if (checkBattleOutcome(state)) return events;
    }
  }

  return events;
}

/**
 * 推進回合與勝敗檢查（火焰結算後呼叫）
 */
export function finishRoundAndStartNext(state) {
  if (state.result) return [];

  // 第 5 關 Boss：7 回合結束仍未擊敗卡爾斯視為失敗（規格書 2.3 / 6.3）
  if (state.turn >= state.stage.turnLimit) {
    if (state.stage.hasBoss) {
      state.result = {
        status: 'defeat',
        reason: `超過 ${state.stage.turnLimit} 回合仍未擊敗指揮官卡爾斯！`
      };
    } else {
      state.result = {
        status: 'victory',
        reason: `成功守住防線 ${state.stage.turnLimit} 回合！`
      };
    }
    state.phase = 'BATTLE_OVER';
    return [];
  }

  state.turn += 1;
  return runEnemyIntentPhase(state);
}

/**
 * 同步執行火焰結算（供測試與非動畫流程使用）
 */
export function finishEnemyExecutePhase(state) {
  if (state.result) return [];
  state.phase = 'FIRE_RESOLVE';
  resolveFirePhaseSync(state, applyDamageToUnit, checkBattleOutcome);
  if (state.result) return [];
  return finishRoundAndStartNext(state);
}

/**
 * 結束玩家階段並同步執行「階段 3：敵人執行階段」＋「階段 4：火焰結算」（規格書 3.2）
 */
export function endPlayerTurn(state) {
  const orderIds = beginEnemyExecutePhase(state);
  if (orderIds.length === 0 && state.phase !== 'ENEMY_EXECUTE') return;

  for (const id of orderIds) {
    executeSingleEnemyAction(state, id);
    if (state.result) return;
  }

  finishEnemyExecutePhase(state);
}

/**
 * 取得場上所有存活敵人目前鎖定的紅格（供 UI 全程渲染）
 */
export function getAllEnemyIntentTiles(state) {
  const result = [];
  for (const enemy of state.enemies) {
    if (!enemy.alive) continue;
    const tiles = getEnemyLockedAttackTiles(enemy, state.map.width, state.map.height);
    for (const t of tiles) {
      const hitsStructure = Boolean(getStructureAt(state, t.x, t.y));
      result.push({ ...t, hitsStructure });
    }
  }
  return result;
}

export {
  stepFireBurnDamage,
  stepFireGuardianCheck,
  stepFireSpread,
  stepFireExtinguish
};
