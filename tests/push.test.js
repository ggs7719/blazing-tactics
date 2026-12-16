import { describe, expect, it } from 'vitest';
import { STAGE_1 } from '../src/data/maps.js';
import {
  createBattleState,
  executeAttack,
  previewAttack
} from '../src/engine/battleState.js';
import { getPushDirection } from '../src/engine/combatMath.js';

describe('推擠系統與撞擊傷害（規格書 3.4 / 3.5）', () => {
  it('領主（劍）攻擊斧兵應觸發武器克制：傷害 +1（變 3）、推擠 +1（變 2）', () => {
    const state = createBattleState({ stage: STAGE_1, seed: 1 });
    const lord = state.heroes.find((h) => h.defId === 'lord');
    const axe = state.enemies.find((e) => e.defId === 'axe');

    // 擺放於空曠處：領主 (4,6)、斧兵 (4,5)，往上方 (4,4) -> (4,3) 皆為空地
    lord.x = 4;
    lord.y = 6;
    axe.x = 4;
    axe.y = 5;
    axe.hp = 4;

    const preview = previewAttack(state, lord.id, { x: 4, y: 5 });
    expect(preview.damage).toBe(3);
    expect(preview.pushDistance).toBe(2);
    expect(preview.triangle.advantage).toBe('advantage');
    expect(preview.pushSim.to).toEqual({ x: 4, y: 3 });
    expect(preview.pushSim.collision).toBeNull();

    executeAttack(state, lord.id, { x: 4, y: 5 });
    expect(axe.alive).toBe(true);
    expect(axe.hp).toBe(1);
    expect(axe.x).toBe(4);
    expect(axe.y).toBe(3);
  });

  it('推擠撞到山地／祭壇／邊界應停在原地並受 1 點撞擊傷害', () => {
    const state = createBattleState({ stage: STAGE_1, seed: 1 });
    const lord = state.heroes.find((h) => h.defId === 'lord');
    const swordEnemy = state.enemies.find((e) => e.defId === 'sword');

    // 第 1 關山地 M 在 (3,5)。把劍兵放在 (3,6)，領主從 (3,7) 往上推 1 格會撞到山地 (3,5)
    lord.x = 3;
    lord.y = 7;
    swordEnemy.x = 3;
    swordEnemy.y = 6;
    swordEnemy.hp = 4;

    const preview = previewAttack(state, lord.id, { x: 3, y: 6 });
    expect(preview.damage).toBe(2); // 劍對劍無克制
    expect(preview.pushDistance).toBe(1);
    expect(preview.pushSim.to).toEqual({ x: 3, y: 6 }); // 停在原地
    expect(preview.pushSim.collision.type).toBe('mountain');
    expect(preview.totalTargetDamage).toBe(3); // 2 攻擊 + 1 撞牆

    executeAttack(state, lord.id, { x: 3, y: 6 });
    expect(swordEnemy.hp).toBe(1);
    expect(swordEnemy.x).toBe(3);
    expect(swordEnemy.y).toBe(6);
  });

  it('推擠撞人應停在原地，被推者與被撞者各受 1 點撞擊傷害', () => {
    const state = createBattleState({ stage: STAGE_1, seed: 1 });
    const lord = state.heroes.find((h) => h.defId === 'lord');
    const swordEnemy = state.enemies.find((e) => e.defId === 'sword');
    const axeEnemy = state.enemies.find((e) => e.defId === 'axe');

    // 領主 (4,6) 打劍兵 (4,5)，後方 (4,4) 站著斧兵
    lord.x = 4;
    lord.y = 6;
    swordEnemy.x = 4;
    swordEnemy.y = 5;
    swordEnemy.hp = 4;
    axeEnemy.x = 4;
    axeEnemy.y = 4;
    axeEnemy.hp = 4;

    executeAttack(state, lord.id, { x: 4, y: 5 });
    expect(swordEnemy.x).toBe(4);
    expect(swordEnemy.y).toBe(5);
    expect(swordEnemy.hp).toBe(1); // 2 + 1 撞人
    expect(axeEnemy.hp).toBe(3); // 1 撞擊傷害
  });

  it('推擠 2 格時第 1 格空地、第 2 格撞牆，應移動 1 格後停住並受 1 點撞擊傷害', () => {
    const state = createBattleState({ stage: STAGE_1, seed: 1 });
    const lord = state.heroes.find((h) => h.defId === 'lord');
    const axeEnemy = state.enemies.find((e) => e.defId === 'axe');

    // 山地 M 在 (3,5)。斧兵在 (3,7)，領主在 (3,8) 往上推 2 格（劍克斧）
    // 第 1 格 (3,6) 空地，第 2 格 (3,5) 山地 -> 停在 (3,6) 並受 1 點撞擊
    lord.x = 3;
    lord.y = 8;
    axeEnemy.x = 3;
    axeEnemy.y = 7;
    axeEnemy.hp = 4;

    executeAttack(state, lord.id, { x: 3, y: 7 });
    expect(axeEnemy.x).toBe(3);
    expect(axeEnemy.y).toBe(6);
    expect(axeEnemy.hp).toBe(0); // 3 攻擊 + 1 撞擊 = 4 倒下
    expect(axeEnemy.alive).toBe(false);
  });

  it('弓箭手斜角射擊亦應觸發直線推擠（主軸優先，平手依上右下左）', () => {
    const dirDiag = getPushDirection({ x: 4, y: 6 }, { x: 5, y: 5 }); // dx=+1, dy=-1 -> 平手取「上」
    expect(dirDiag.key).toBe('up');

    const dirMainX = getPushDirection({ x: 2, y: 6 }, { x: 4, y: 5 }); // dx=+2, dy=-1 -> X 軸「右」
    expect(dirMainX.key).toBe('right');
  });
});
