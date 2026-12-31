import { describe, expect, it } from 'vitest';
import { ALL_STAGES, STAGE_1, STAGE_5, TERRAIN } from '../src/data/maps.js';
import {
  createBattleState,
  endPlayerTurn,
  executeAttack,
  finishRoundAndStartNext,
  moveHero,
  previewAttack,
  runEnemyIntentPhase
} from '../src/engine/battleState.js';
import {
  extinguishTile,
  getFireSpreadPreviewTiles,
  igniteTile,
  resolveFirePhaseSync
} from '../src/engine/fire.js';
import { getTile } from '../src/engine/pathfinding.js';
import {
  applyRunUpgrade,
  createRunState,
  drawUpgradeChoices,
  processStageClear
} from '../src/engine/runState.js';
import {
  STORAGE_KEYS,
  loadLobbyProgress,
  loadRunProgress,
  saveLobbyProgress,
  saveRunProgress
} from '../src/save/storage.js';
import { renderHud } from '../src/ui/hud.js';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
}

function makeCleanStage1State() {
  const state = createBattleState({
    stage: STAGE_1,
    heroIds: ['lord', 'knight', 'archer'],
    seed: 12345
  });
  for (let y = 1; y <= state.map.height; y++) {
    for (let x = 1; x <= state.map.width; x++) {
      const tile = getTile(state, x, y);
      tile.burningTicks = 0;
    }
  }
  return state;
}

describe('火焰系統（規格書第 4 章）', () => {
  it('燃燒傷害不疊加（同時在燃燒格與燃燒狀態下每回合最多扣 1 點）', () => {
    const state = makeCleanStage1State();
    const lord = state.heroes.find((h) => h.defId === 'lord');
    // STAGE_1 (3, 5) 是山丘，設為森林並點燃
    const tile = getTile(state, lord.x, lord.y);
    tile.terrain = TERRAIN.FOREST;
    igniteTile(state, lord.x, lord.y);
    const startHp = lord.hp;

    resolveFirePhaseSync(
      state,
      (s, unitId, dmg) => {
        const u = [...s.heroes, ...s.enemies].find((x) => x.id === unitId);
        if (u) u.hp -= dmg;
      },
      () => {}
    );

    expect(lord.hp).toBe(startHp - 1);
  });

  it('祭壇／城鎮相鄰有火時每回合守護值最多扣 1（不依火格數疊扣）', () => {
    const state = makeCleanStage1State();
    state.enemies = [];
    const altar = state.map.structures[0]; // (5, 4)
    // 在祭壇上、下、左放森林並全部點燃
    for (const [dx, dy] of [
      [0, -1],
      [0, 1],
      [-1, 0]
    ]) {
      const t = getTile(state, altar.x + dx, altar.y + dy);
      t.terrain = TERRAIN.FOREST;
      igniteTile(state, altar.x + dx, altar.y + dy);
    }

    const startGuardian = state.guardian;
    resolveFirePhaseSync(state, () => {}, () => {});
    expect(state.guardian).toBe(startGuardian - 1);
  });

  it('火焰僅向四方向相鄰森林蔓延，且同一輪新點燃者不會連鎖再蔓延', () => {
    const state = makeCleanStage1State();
    state.enemies = [];
    // 建一條 3 格連通森林：(1,1)-(2,1)-(3,1)，僅點燃 (1,1)
    getTile(state, 1, 1).terrain = TERRAIN.FOREST;
    getTile(state, 2, 1).terrain = TERRAIN.FOREST;
    getTile(state, 3, 1).terrain = TERRAIN.FOREST;
    getTile(state, 2, 2).terrain = TERRAIN.PLAIN;
    igniteTile(state, 1, 1);

    const preview = getFireSpreadPreviewTiles(state);
    expect(preview).toEqual([{ x: 2, y: 1 }]);

    resolveFirePhaseSync(state, () => {}, () => {});

    expect(getTile(state, 2, 1).burningTicks).toBe(2);
    expect(getTile(state, 3, 1).burningTicks).toBe(0);
    expect(getTile(state, 2, 2).burningTicks).toBe(0);
  });

  it('森林燃燒 2 回合熄滅後轉為焦土且不可再燃燒', () => {
    const state = makeCleanStage1State();
    state.enemies = [];
    const tile = getTile(state, 1, 1);
    tile.terrain = TERRAIN.FOREST;
    igniteTile(state, 1, 1);
    expect(tile.burningTicks).toBe(2);

    resolveFirePhaseSync(state, () => {}, () => {});
    expect(tile.burningTicks).toBe(1);
    expect(tile.terrain).toBe(TERRAIN.FOREST);

    resolveFirePhaseSync(state, () => {}, () => {});
    expect(tile.burningTicks).toBe(0);
    expect(tile.terrain).toBe(TERRAIN.SCORCHED);
    expect(igniteTile(state, 1, 1)).toBe(false);
  });

  it('踏入河流或使用滅火水箭可撲滅燃燒狀態並熄滅目標格火勢', () => {
    const state = makeCleanStage1State();
    const archer = state.heroes.find((h) => h.defId === 'archer');
    archer.burningTicks = 2;
    const riverTile = getTile(state, 2, 6);
    riverTile.terrain = TERRAIN.RIVER;
    archer.x = 1;
    archer.y = 6;

    const moved = moveHero(state, archer.id, { x: 2, y: 6 });
    expect(moved).toBe(true);
    expect(archer.burningTicks).toBe(0);

    // 測試滅火水箭熄滅目標格周圍火焰
    const fireTile = getTile(state, 5, 6);
    fireTile.terrain = TERRAIN.FOREST;
    igniteTile(state, 5, 6);
    archer.x = 5;
    archer.y = 4;
    archer.hasActed = false;
    archer.skillCooldown = 0;

    const res = executeAttack(state, archer.id, { x: 5, y: 6 }, true);
    expect(res).toBeTruthy();
    expect(fireTile.burningTicks).toBe(0);
  });
});

describe('卡爾斯 Boss 與第 5 關規則（規格書 6.3 / 7.2）', () => {
  it('第 5 關存在 Boss 卡爾斯，擊敗即刻勝利，第 7 回合結束未擊敗則失敗', () => {
    const state = createBattleState({
      stage: STAGE_5,
      heroIds: ['lord', 'knight', 'archer'],
      seed: 99
    });
    const karls = state.enemies.find((e) => e.defId === 'karls');
    expect(karls).toBeTruthy();
    expect(karls.maxHp).toBe(12);

    // 測試第 3 次意圖鎖定為 3 格「烈焰橫掃」
    karls.intentCount = 2;
    karls.x = 4;
    karls.y = 4;
    const lord = state.heroes.find((h) => h.defId === 'lord');
    lord.x = 4;
    lord.y = 5;
    runEnemyIntentPhase(state);
    expect(karls.isSweep).toBe(true);
    expect(karls.lockedOffsets.length).toBe(3);

    // 測試擊敗卡爾斯立即勝利
    state.phase = 'PLAYER_TURN';
    karls.hp = 1;
    lord.x = karls.x;
    lord.y = karls.y < 8 ? karls.y + 1 : karls.y - 1;
    lord.hasActed = false;
    const hit = executeAttack(state, lord.id, { x: karls.x, y: karls.y }, false);
    expect(hit).toBeTruthy();
    expect(state.result?.status).toBe('victory');

    // 測試 7 回合未擊敗 Boss 失敗
    const stateTimeout = createBattleState({
      stage: STAGE_5,
      heroIds: ['lord', 'knight', 'archer'],
      seed: 99
    });
    stateTimeout.turn = 7;
    stateTimeout.enemies = stateTimeout.enemies.filter((e) => e.defId === 'karls');
    finishRoundAndStartNext(stateTimeout);
    expect(stateTimeout.result?.status).toBe('defeat');
  });
});

describe('一輪流程、升級與存檔（規格書第 2、8、10.3 章）', () => {
  it('過關結算應回復存活英雄 2 點、倒下者半血無條件進位回歸並給予 3 選 1 升級', () => {
    const run = createRunState({
      heroIds: ['lord', 'knight', 'archer'],
      permanentUpgrades: {},
      seed: 777
    });
    const battle = createBattleState({
      stage: ALL_STAGES[0],
      heroIds: ['lord', 'knight', 'archer'],
      heroRoster: run.roster,
      guardian: run.guardian,
      seed: 777
    });

    const bLord = battle.heroes.find((h) => h.defId === 'lord');
    const bKnight = battle.heroes.find((h) => h.defId === 'knight');
    bLord.hp = 2;
    bKnight.hp = 0;
    bKnight.alive = false;

    const clearRes = processStageClear(run, battle);
    expect(clearRes.finished).toBe(false);
    expect(clearRes.stageEmber).toBe(15); // 10 + 5 無傷守衛
    expect(run.phase).toBe('UPGRADE_CHOICE');
    expect(run.currentUpgradeChoices).toHaveLength(3);

    const rLord = run.roster.find((h) => h.defId === 'lord');
    const rKnight = run.roster.find((h) => h.defId === 'knight');
    expect(rLord.hp).toBe(4);
    expect(rKnight.hp).toBe(Math.ceil(rKnight.maxHp / 2)); // ceil(7/2) = 4

    const picked = drawUpgradeChoices(run, 1)[0];
    applyRunUpgrade(run, picked.id, 'lord');
    expect(run.appliedUpgrades).toContain(picked.id);
    expect(run.stageIndex).toBe(1);
    expect(run.phase).toBe('STAGE_INTRO');
  });

  it('localStorage 存檔讀取與損毀／版本不符退回邏輯應保留大廳進度', () => {
    const mem = createMemoryStorage();
    saveLobbyProgress({ ember: 45, clears: 2, permanentUpgrades: { sacred_flame: 1 } }, mem);

    const run = createRunState({ heroIds: ['lord', 'knight', 'mage'], seed: 55 });
    saveRunProgress(run, mem);

    const loaded = loadRunProgress(mem);
    expect(loaded.corrupted).toBe(false);
    expect(loaded.run.seed).toBe(55);

    // 模擬版本不符／格式損毀
    mem.setItem(STORAGE_KEYS.RUN, JSON.stringify({ version: 999, run: {} }));
    const broken = loadRunProgress(mem);
    expect(broken.corrupted).toBe(true);
    expect(broken.run).toBeNull();

    // 大廳進度必須完整保留
    const lobby = loadLobbyProgress(mem);
    expect(lobby.ember).toBe(45);
    expect(lobby.clears).toBe(2);
    expect(lobby.permanentUpgrades.sacred_flame).toBe(1);
  });

  it('致命攻擊預覽不應回傳推擠與撞擊傷害，水箭精通應同步更新技能說明，且一輪 5 關可完整通關', () => {
    const state = makeCleanStage1State();
    const lord = state.heroes.find((h) => h.defId === 'lord');
    const enemy = state.enemies[0];
    enemy.hp = 1;
    lord.x = enemy.x;
    lord.y = enemy.y < 8 ? enemy.y + 1 : enemy.y - 1;

    const preview = previewAttack(state, lord.id, { x: enemy.x, y: enemy.y }, false);
    expect(preview.targetWillDie).toBe(true);
    expect(preview.pushSim).toBeNull();
    expect(preview.newEnemyIntentTiles).toEqual([]);

    // 測試撞擊補刀預覽：攻擊傷害不足但撞擊 -1 擊殺時應保留 pushSim 且 lethalByAttack=false
    const stateColKill = makeCleanStage1State();
    const cLord = stateColKill.heroes.find((h) => h.defId === 'lord');
    const cEnemy = stateColKill.enemies.find((e) => e.defId === 'sword' || e.weapon === 'sword') ?? stateColKill.enemies[0];
    cEnemy.hp = 3;
    cEnemy.weapon = 'sword';
    cEnemy.x = 1;
    cEnemy.y = 4;
    cLord.x = 2;
    cLord.y = 4;
    const colPreview = previewAttack(stateColKill, cLord.id, { x: 1, y: 4 }, false);
    expect(colPreview.damage).toBe(2);
    expect(colPreview.lethalByAttack).toBe(false);
    expect(colPreview.targetWillDie).toBe(true);
    expect(colPreview.pushSim?.collision).toBeTruthy();

    // 模擬完整 5 關一輪流程（含 B 過關守護 +1 與 C 法師點火冷卻）
    const run = createRunState({ heroIds: ['lord', 'knight', 'archer'], seed: 2026 });
    applyRunUpgrade(run, 'archer_water', 'archer');
    const archerRoster = run.roster.find((h) => h.defId === 'archer');
    expect(archerRoster.skill.description).toContain('相鄰格');

    // 第 1-5 關模擬通關並記錄每關守護值
    run.stageIndex = 0;
    const guardianTrace = [];
    for (let s = 0; s < ALL_STAGES.length; s++) {
      const b = createBattleState({
        stage: ALL_STAGES[s],
        heroIds: ['lord', 'knight', 'archer'],
        heroRoster: run.roster,
        guardian: Math.max(1, run.guardian - 2), // 模擬每關扣 2 點守護後過關
        seed: 2026 + s
      });
      // 模擬殲滅所有敵人過關
      b.enemies.forEach((e) => {
        e.hp = 0;
        e.alive = false;
      });
      const clearRes = processStageClear(run, b);
      guardianTrace.push(run.guardian);
      if (!clearRes.finished) {
        expect(clearRes.guardianRestored).toBe(1);
        const choices = drawUpgradeChoices(run, s);
        applyRunUpgrade(run, choices[0].id, 'lord');
      } else {
        expect(run.outcome).toBe('victory');
      }
    }
    expect(guardianTrace).toEqual([7, 6, 5, 4, 2]);
    expect(run.clearedStages).toBe(5);
  });

  it('第 2 回合敵人鎖定意圖後，renderHud 檢視敵人與攻擊預覽不應拋出錯誤', () => {
    const state = makeCleanStage1State();
    runEnemyIntentPhase(state); // 進入第 2 回合意圖並切回 PLAYER_TURN
    const lord = state.heroes.find((h) => h.defId === 'lord');
    const enemy = state.enemies.find((e) => e.alive);
    lord.x = enemy.x;
    lord.y = enemy.y < 8 ? enemy.y + 1 : enemy.y - 1;
    previewAttack(state, lord.id, { x: enemy.x, y: enemy.y }, false);

    const mockContainer = {
      innerHTML: '',
      querySelector: () => null,
      querySelectorAll: () => []
    };

    expect(() =>
      renderHud(mockContainer, state, {
        inspectedUnitId: enemy.id,
        inspectedTilePos: { x: enemy.x, y: enemy.y }
      })
    ).not.toThrow();
    expect(mockContainer.innerHTML).toContain('確認執行攻擊');
  });
});
