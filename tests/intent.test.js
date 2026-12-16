import { describe, expect, it } from 'vitest';
import { STAGE_1 } from '../src/data/maps.js';
import {
  cancelHeroMove,
  createBattleState,
  endPlayerTurn,
  executeAttack,
  getAllEnemyIntentTiles,
  moveHero,
  previewAttack
} from '../src/engine/battleState.js';
import { getReachableTiles } from '../src/engine/pathfinding.js';

describe('敵人意圖、推擠平移、移動消耗與勝負判定（規格書 2.3 / 3.2 / 3.3 / 6.2）', () => {
  it('敵人意圖應鎖定紅格並賦予執行順序編號，推擠後紅格跟著平移', () => {
    const state = createBattleState({ stage: STAGE_1, seed: 20261216 });
    const lord = state.heroes.find((h) => h.defId === 'lord');
    const swordEnemy = state.enemies.find((e) => e.defId === 'sword');

    // 手動設定劍兵位於 (5,2) 並鎖定攻擊正下方 (5,3) 聖火祭壇
    swordEnemy.x = 5;
    swordEnemy.y = 2;
    swordEnemy.hp = 4;
    swordEnemy.lockedOffset = { dx: 0, dy: 1 };
    swordEnemy.lockedDir = { key: 'down', label: '下', dx: 0, dy: 1 };

    // 領主站在 (6,2) 往左推劍兵 1 格到 (4,2)
    lord.x = 6;
    lord.y = 2;

    const preview = previewAttack(state, lord.id, { x: 5, y: 2 });
    expect(preview.pushSim.to).toEqual({ x: 4, y: 2 });
    // 預覽必須畫出推擠後的新紅格：(4,2) + (0,1) = (4,3)
    expect(preview.newEnemyIntentTiles).toHaveLength(1);
    expect(preview.newEnemyIntentTiles[0].x).toBe(4);
    expect(preview.newEnemyIntentTiles[0].y).toBe(3);

    executeAttack(state, lord.id, { x: 5, y: 2 });

    // 執行後場上該劍兵的紅格應平移至 (4,3)，不再打到祭壇 (5,3)
    const intentTiles = getAllEnemyIntentTiles(state).filter(
      (t) => t.enemyId === swordEnemy.id
    );
    expect(intentTiles).toHaveLength(1);
    expect(intentTiles[0].x).toBe(4);
    expect(intentTiles[0].y).toBe(3);
    expect(intentTiles[0].hitsStructure).toBe(false);
  });

  it('敵人執行階段應依編號攻擊，打到自己人照常扣血（不分敵我），打到祭壇守護值 -1', () => {
    const state = createBattleState({ stage: STAGE_1, seed: 1 });
    const axe = state.enemies.find((e) => e.defId === 'axe');
    const sword = state.enemies.find((e) => e.defId === 'sword');
    const extraAxe = state.enemies.filter((e) => e.defId === 'axe')[1];

    // 讓斧兵1 鎖定打到 (4,3) 上站著的劍兵，斧兵2 鎖定打祭壇 (5,3)
    axe.x = 4;
    axe.y = 2;
    axe.lockedOffset = { dx: 0, dy: 1 };
    axe.lockedDir = { key: 'down', label: '下', dx: 0, dy: 1 };

    sword.x = 4;
    sword.y = 3;
    sword.hp = 4;
    sword.lockedOffset = null;

    extraAxe.x = 5;
    extraAxe.y = 2;
    extraAxe.lockedOffset = { dx: 0, dy: 1 };
    extraAxe.lockedDir = { key: 'down', label: '下', dx: 0, dy: 1 };

    const guardianBefore = state.guardian;
    endPlayerTurn(state);

    // 斧兵1 打中劍兵：斧被劍克制（傷害 2 - 1 = 1，4 - 1 = 3）；斧兵2 打中祭壇 守護值 -1
    expect(sword.hp).toBe(3);
    expect(state.guardian).toBe(guardianBefore - 1);
  });

  it('森林移動消耗為 2，且英雄在行動前可取消移動回到原位', () => {
    const state = createBattleState({ stage: STAGE_1, seed: 1 });
    const lord = state.heroes.find((h) => h.defId === 'lord'); // move = 4
    // 領主在 (2,7)，往上 (2,6)->平地(1), (2,5)->平地(2), (2,4)->平地(3)
    // 森林在 (2,3) 消耗 2 -> 共需 5 點移動力，應不可達；從 (2,4) 出發則可達 (2,3)
    lord.x = 2;
    lord.y = 5;
    const reachable = getReachableTiles(state, lord);
    // (2,5) -> (2,4) [1] -> (2,3)森林 [1+2=3] 可達；(2,2)森林 [3+2=5 > 4] 不可達
    expect(reachable.some((p) => p.x === 2 && p.y === 3)).toBe(true);
    expect(reachable.some((p) => p.x === 2 && p.y === 2)).toBe(false);

    const moved = moveHero(state, lord.id, { x: 2, y: 3 });
    expect(moved).toBe(true);
    expect(lord.x).toBe(2);
    expect(lord.y).toBe(3);

    const canceled = cancelHeroMove(state, lord.id);
    expect(canceled).toBe(true);
    expect(lord.x).toBe(2);
    expect(lord.y).toBe(5);
    expect(lord.hasMoved).toBe(false);
  });

  it('第 3 回合應於 S 格出現增援；若場上敵人提前全滅則即刻勝利', () => {
    const state = createBattleState({ stage: STAGE_1, seed: 1 });

    // 先測試第 3 回合增援（讓敵人遠離祭壇以免死局）
    state.enemies.forEach((e) => {
      e.lockedOffset = null;
    });
    endPlayerTurn(state); // 結束第 1 回合 -> 進入第 2 回合
    expect(state.turn).toBe(2);
    expect(state.enemies.length).toBe(3);

    state.enemies.forEach((e) => {
      e.lockedOffset = null;
    });
    endPlayerTurn(state); // 結束第 2 回合 -> 進入第 3 回合，S(5,1) 增援登場
    expect(state.turn).toBe(3);
    expect(state.enemies.length).toBe(4);

    // 測試提前殲滅場上敵人即刻勝利（開新局於第 1 回合清光敵人）
    const state2 = createBattleState({ stage: STAGE_1, seed: 1 });
    const lord = state2.heroes.find((h) => h.defId === 'lord');
    state2.enemies.forEach((e, idx) => {
      if (idx > 0) {
        e.alive = false;
        e.hp = 0;
      } else {
        e.x = 4;
        e.y = 5;
        e.hp = 2;
      }
    });
    lord.x = 4;
    lord.y = 6;
    executeAttack(state2, lord.id, { x: 4, y: 5 });

    expect(state2.result?.status).toBe('victory');
    expect(state2.phase).toBe('BATTLE_OVER');
  });

  it('我方英雄攻擊後若尚未移動，本回合仍可移動（先攻後移）', () => {
    const state = createBattleState({ stage: STAGE_1, seed: 1 });
    const lord = state.heroes.find((h) => h.defId === 'lord');
    const swordEnemy = state.enemies.find((e) => e.defId === 'sword');

    lord.x = 4;
    lord.y = 6;
    swordEnemy.x = 4;
    swordEnemy.y = 5;
    swordEnemy.hp = 4;

    executeAttack(state, lord.id, { x: 4, y: 5 });
    expect(lord.hasActed).toBe(true);
    expect(lord.hasMoved).toBe(false);
    expect(state.selectedHeroId).toBe(lord.id);

    const movedAfterAttack = moveHero(state, lord.id, { x: 5, y: 6 });
    expect(movedAfterAttack).toBe(true);
    expect(lord.hasMoved).toBe(true);
    expect(lord.x).toBe(5);
    expect(lord.y).toBe(6);
  });

  it('每場開場應至少有 1 隻且不超過 1/4 敵人隨機配置，且不同種子會產生不同初始座標', () => {
    const seenPositions = new Set();
    for (let s = 1; s <= 20; s++) {
      const st = createBattleState({ stage: STAGE_1, seed: s * 997 });
      const randomEnemies = st.enemies.filter((e) => e.isRandomSpawn);
      expect(randomEnemies.length).toBeGreaterThanOrEqual(1);
      expect(randomEnemies.length).toBeLessThanOrEqual(
        Math.max(1, Math.floor(st.enemies.length / 4))
      );
      // 從 initialMoveRecords 還原該敵人的初始座標
      const r = randomEnemies[0];
      const rec = st.initialMoveRecords.find((m) => m.enemyId === r.id);
      const initPos = rec ? rec.from : { x: r.x, y: r.y };
      seenPositions.add(`${initPos.x},${initPos.y}`);
    }
    expect(seenPositions.size).toBeGreaterThanOrEqual(2);
  });
});
