import { DEFAULT_HERO_IDS, HERO_DEFS } from '../data/heroes.js';
import { ENEMY_DEFS } from '../data/enemies.js';
import { STAGE_1, parseMapGrid, TERRAIN_INFO } from '../data/maps.js';
import {
  DIRECTIONS,
  calculateCombatPreviewNumbers,
  getPushDirection
} from './combatMath.js';
import {
  computeSingleEnemyIntent,
  getEnemyLockedAttackTiles
} from './enemyAi.js';
import {
  getAttackableTargets,
  getReachableTiles,
  getStructureAt,
  getTile,
  getUnitAt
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

function makeHeroInstance(heroId, pos) {
  const def = HERO_DEFS[heroId];
  return {
    id: `hero_${heroId}`,
    defId: heroId,
    faction: 'hero',
    name: def.name,
    shortLabel: def.shortLabel,
    weapon: def.weapon,
    weaponLabel: def.weaponLabel,
    color: def.color,
    hp: def.maxHp,
    maxHp: def.maxHp,
    move: def.move,
    attack: { ...def.attack },
    x: pos.x,
    y: pos.y,
    alive: true,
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
    name: def.name,
    shortLabel: def.shortLabel,
    weapon: def.weapon,
    weaponLabel: def.weaponLabel,
    color: def.color,
    hp: def.maxHp,
    maxHp: def.maxHp,
    move: def.move,
    attack: { ...def.attack },
    priority: [...def.priority],
    x: pos.x,
    y: pos.y,
    alive: true,
    intentOrder,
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
  seed = Math.floor(Math.random() * 0xffffffff)
} = {}) {
  const rng = createSeededRng(seed);
  const map = parseMapGrid(stage.gridRows);

  const selectedHeroes = heroIds.slice(0, 3);
  const heroes = selectedHeroes.map((hId, idx) =>
    makeHeroInstance(hId, map.deployPositions[idx])
  );

  // 固定敵人（由上至下、由左至右對應 fixedEnemies）
  const enemies = [];
  let seq = 1;
  stage.fixedEnemies.forEach((enemyType, idx) => {
    const pos = map.fixedEnemyPositions[idx];
    enemies.push(makeEnemyInstance(enemyType, pos, seq, seq));
    seq++;
  });

  // 隨機候選格抽樣（規格書 10.2：至少 1 隻隨機、最多不超過開場總敵數 1/4）
  const totalInitial = stage.fixedEnemies.length + stage.randomEnemies.length;
  const maxRandomCount = Math.max(1, Math.floor(totalInitial / 4));
  const randomPool = [...map.randomEnemyCandidates];
  const randomCount = Math.min(stage.randomEnemies.length, maxRandomCount, randomPool.length);

  stage.randomEnemies.slice(0, randomCount).forEach((enemyType) => {
    const pickIdx = Math.floor(rng() * randomPool.length);
    const pos = randomPool.splice(pickIdx, 1)[0];
    const unit = makeEnemyInstance(enemyType, pos, seq, seq);
    unit.isRandomSpawn = true;
    enemies.push(unit);
    seq++;
  });

  const state = {
    seed,
    stage,
    map,
    turn: 1,
    phase: 'PLAYER_TURN', // 初始即執行一次敵人意圖階段後進入玩家階段
    guardian: stage.guardianInitial,
    guardianMax: stage.guardianInitial,
    heroes,
    enemies,
    nextEnemySeq: seq,
    pendingReinforcements: stage.reinforcements.map((r) => ({ ...r })),
    lastTurnReinforcements: [],
    initialMoveRecords: [],
    selectedHeroId: null,
    actionMode: 'move', // 'move' | 'attack'
    pendingPreview: null,
    result: null, // null | { status: 'victory' | 'defeat', reason: string }
    logs: []
  };

  // 第一回合由我方先行動：敵人留於初始（含隨機）站位，不於開局搶先移動
  state.enemies.forEach((enemy, idx) => {
    enemy.intentOrder = idx + 1;
  });
  return state;
}

/**
 * 檢查勝負條件（規格書 2.4 / 3.7：達成當下立即結算）
 */
export function checkBattleOutcome(state) {
  if (state.result) return state.result;

  if (state.guardian <= 0) {
    state.guardian = 0;
    state.result = { status: 'defeat', reason: '守護值歸零，聖火祭壇失守！' };
    state.phase = 'BATTLE_OVER';
    return state.result;
  }

  if (state.heroes.every((h) => !h.alive)) {
    state.result = { status: 'defeat', reason: '3 位英雄全數倒下！' };
    state.phase = 'BATTLE_OVER';
    return state.result;
  }

  // 提前殲滅場上全部敵人即刻勝利（無須等待尚未登場的增援）
  if (state.enemies.every((e) => !e.alive)) {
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
  if (state.result) return;
  state.phase = 'ENEMY_INTENT';

  // 檢查本回合增援（規格書 3.2 / 6.2）
  state.lastTurnReinforcements = [];
  const arriving = state.pendingReinforcements.filter((r) => r.turn === state.turn);
  state.pendingReinforcements = state.pendingReinforcements.filter((r) => r.turn !== state.turn);

  for (const rein of arriving) {
    const spawnBase = state.map.spawnPositions[0];
    if (!spawnBase) continue;
    const spawnPos = findNearestFreeTile(state, spawnBase);
    if (spawnPos) {
      const order = state.enemies.filter((e) => e.alive).length + 1;
      const unit = makeEnemyInstance(rein.type, spawnPos, state.nextEnemySeq++, order);
      state.enemies.push(unit);
      state.lastTurnReinforcements.push({ name: unit.name, x: spawnPos.x, y: spawnPos.y });
      state.logs.push(`第 ${state.turn} 回合增援：${unit.name} 登場於 (${spawnPos.x},${spawnPos.y})`);
    }
  }

  // 重新編號存活敵人並計算意圖
  const moveRecords = [];
  const aliveEnemies = state.enemies.filter((e) => e.alive);
  aliveEnemies.forEach((enemy, idx) => {
    enemy.intentOrder = idx + 1;
    const from = { x: enemy.x, y: enemy.y };
    const intent = computeSingleEnemyIntent(state, enemy);
    if (intent) {
      enemy.x = intent.moveTo.x;
      enemy.y = intent.moveTo.y;
      enemy.lockedOffset = intent.lockedOffset;
      enemy.lockedDir = intent.lockedDir;
      enemy.targetKind = intent.targetKind;
      enemy.targetName = intent.targetName;
      if (from.x !== enemy.x || from.y !== enemy.y) {
        moveRecords.push({ enemyId: enemy.id, from, to: { x: enemy.x, y: enemy.y } });
      }
    }
  });

  // 進入玩家階段
  state.phase = 'PLAYER_TURN';
  for (const h of state.heroes) {
    h.hasMoved = false;
    h.hasActed = false;
    h.movedFrom = null;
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

export function selectHero(state, heroId) {
  if (state.phase !== 'PLAYER_TURN' || state.result) return;
  const hero = state.heroes.find((h) => h.id === heroId && h.alive);
  if (!hero) {
    state.selectedHeroId = null;
    state.pendingPreview = null;
    return;
  }
  state.selectedHeroId = heroId;
  state.pendingPreview = null;
  state.actionMode = hero.hasMoved ? 'attack' : 'move';
}

export function moveHero(state, heroId, targetPos) {
  if (state.phase !== 'PLAYER_TURN' || state.result) return false;
  const hero = state.heroes.find((h) => h.id === heroId && h.alive);
  if (!hero || hero.hasMoved) return false;

  const reachable = getReachableTiles(state, hero);
  const canReach = reachable.some((p) => p.x === targetPos.x && p.y === targetPos.y);
  if (!canReach) return false;

  // 若尚未攻擊，記錄原位以支援「取消移動」；若已攻擊後才移動，則不可取消且結束本回合行動
  hero.movedFrom = hero.hasActed ? null : { x: hero.x, y: hero.y };
  hero.x = targetPos.x;
  hero.y = targetPos.y;
  hero.hasMoved = true;
  state.pendingPreview = null;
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
  hero.movedFrom = null;
  state.selectedHeroId = null;
  state.pendingPreview = null;
  return true;
}

/**
 * 計算攻擊預覽（規格書 3.4 / 3.5）：
 * 包含傷害、武器三角、推擠落點、撞擊傷害與推擠後敵人新紅格位置
 */
export function previewAttack(state, attackerId, targetPos) {
  const attacker = state.heroes.find((h) => h.id === attackerId && h.alive);
  if (!attacker || attacker.hasActed) return null;

  const targets = getAttackableTargets(state, attacker);
  const match = targets.find((t) => t.x === targetPos.x && t.y === targetPos.y);
  if (!match) return null;

  const targetUnit = match.unit;
  const targetTile = getTile(state, targetUnit.x, targetUnit.y);
  const numbers = calculateCombatPreviewNumbers(attacker, targetUnit, targetTile);
  const pushDir = numbers.pushDistance > 0 ? getPushDirection(attacker, targetUnit) : null;
  const pushSim = pushDir
    ? simulatePush(state, targetUnit.id, pushDir, numbers.pushDistance)
    : null;

  // 模擬攻擊＋撞擊後是否死亡，以及若存活且為敵人時的新意圖紅格
  const collisionDmg =
    pushSim?.collisionDamages
      .filter((d) => d.unitId === targetUnit.id)
      .reduce((sum, d) => sum + d.amount, 0) ?? 0;
  const totalTargetDamage = numbers.damage + collisionDmg;
  const targetWillDie = targetUnit.hp - totalTargetDamage <= 0;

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
    attackerId: attacker.id,
    targetId: targetUnit.id,
    targetPos: { x: targetUnit.x, y: targetUnit.y },
    damage: numbers.damage,
    triangle: numbers.triangle,
    forestCoverMod: numbers.forestCoverMod,
    pushDistance: numbers.pushDistance,
    pushDir,
    pushSim,
    totalTargetDamage,
    targetWillDie,
    newEnemyIntentTiles
  };

  state.pendingPreview = preview;
  return preview;
}

function applyDamageToUnit(state, unitId, amount) {
  const unit =
    state.heroes.find((h) => h.id === unitId && h.alive) ??
    state.enemies.find((e) => e.id === unitId && e.alive);
  if (!unit) return;

  unit.hp = Math.max(0, unit.hp - amount);
  if (unit.hp === 0) {
    unit.alive = false;
    if (unit.faction === 'enemy') {
      unit.lockedOffset = null;
      unit.lockedDir = null;
    }
    state.logs.push(`${unit.name} 倒下！`);
  }
}

export function executeAttack(state, attackerId, targetPos) {
  if (state.phase !== 'PLAYER_TURN' || state.result) return null;
  const preview = previewAttack(state, attackerId, targetPos);
  if (!preview) return null;

  const attacker = state.heroes.find((h) => h.id === attackerId);
  const target = state.enemies.find((e) => e.id === preview.targetId);
  const events = [];

  // 1. 基礎傷害
  applyDamageToUnit(state, target.id, preview.damage);
  events.push({ type: 'damage', x: target.x, y: target.y, amount: preview.damage, unitId: target.id });
  state.logs.push(`${attacker.name} 使用「${attacker.attack.name}」對 ${target.name} 造成 ${preview.damage} 點傷害`);

  // 2. 若目標仍存活且有推擠，執行推擠與撞擊傷害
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
      const u =
        state.enemies.find((e) => e.id === cd.unitId) ??
        state.heroes.find((h) => h.id === cd.unitId);
      events.push({ type: 'collision', x: u.x, y: u.y, amount: cd.amount, unitId: u.id });
      state.logs.push(`${u.name} 受撞擊傷害 ${cd.amount} 點`);
    }
  }

  attacker.hasActed = true;
  attacker.movedFrom = null;
  // 若攻擊前尚未移動，保留選取讓玩家可接著移動
  state.selectedHeroId = attacker.hasMoved ? null : attacker.id;
  state.pendingPreview = null;

  checkBattleOutcome(state);
  return events;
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
 * 執行單一敵人的鎖定攻擊（供 UI 逐隻播放過程，亦供 endPlayerTurn 同步呼叫）
 */
export function executeSingleEnemyAction(state, enemyId) {
  const events = [];
  if (state.result) return events;

  const enemy = state.enemies.find((e) => e.id === enemyId && e.alive);
  if (!enemy) return events;

  const lockedTiles = getEnemyLockedAttackTiles(enemy, state.map.width, state.map.height);
  if (lockedTiles.length === 0) return events;

  for (const tileAttack of lockedTiles) {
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
      const numbers = calculateCombatPreviewNumbers(enemy, victim, victimTile);
      applyDamageToUnit(state, victim.id, numbers.damage);
      events.push({ type: 'damage', x: victim.x, y: victim.y, amount: numbers.damage, unitId: victim.id });
      state.logs.push(`${enemy.name} 攻擊 ${victim.name} 造成 ${numbers.damage} 點傷害`);

      if (victim.alive && numbers.pushDistance > 0 && tileAttack.dir) {
        const sim = simulatePush(state, victim.id, tileAttack.dir, numbers.pushDistance);
        victim.x = sim.to.x;
        victim.y = sim.to.y;
        if (sim.moved) {
          events.push({ type: 'push', x: sim.to.x, y: sim.to.y, unitId: victim.id });
        }
        for (const cd of sim.collisionDamages) {
          applyDamageToUnit(state, cd.unitId, cd.amount);
          const u =
            state.enemies.find((e) => e.id === cd.unitId) ??
            state.heroes.find((h) => h.id === cd.unitId);
          events.push({ type: 'collision', x: u.x, y: u.y, amount: cd.amount, unitId: u.id });
        }
      }

      if (checkBattleOutcome(state)) return events;
    }
  }

  return events;
}

/**
 * 結束敵人執行階段：檢查守衛回合數並進入下一回合意圖階段
 */
export function finishEnemyExecutePhase(state) {
  if (state.result) return [];
  if (state.turn >= state.stage.turnLimit) {
    state.result = {
      status: 'victory',
      reason: `成功守住聖火祭壇 ${state.stage.turnLimit} 回合！`
    };
    state.phase = 'BATTLE_OVER';
    return [];
  }

  state.turn += 1;
  return runEnemyIntentPhase(state);
}

/**
 * 結束玩家階段並同步執行「階段 3：敵人執行階段」（規格書 3.2）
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
