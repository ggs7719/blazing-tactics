import { describe, expect, it } from 'vitest';
import { ALL_STAGES, STAGE_1 } from '../src/data/maps.js';
import { validateMapStage } from '../src/engine/mapValidator.js';

describe('地圖驗證（規格書 7.4）', () => {
  it('第 1 至第 5 關所有地圖應通過全部驗證規則', () => {
    expect(ALL_STAGES).toHaveLength(5);
    for (const stage of ALL_STAGES) {
      const res = validateMapStage(stage);
      expect(res.errors, `${stage.name} 驗證錯誤`).toEqual([]);
      expect(res.valid).toBe(true);
    }
  });

  it('森林區塊超過 6 格時應回報錯誤', () => {
    const badStage = {
      ...STAGE_1,
      gridRows: [
        '.E..S.E.',
        '.FFFF??.',
        '.FFFF...',
        '....A...',
        '..M..F..',
        '........',
        '.D.D.D..',
        '........'
      ]
    };
    const res = validateMapStage(badStage);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes('超過上限 6 格'))).toBe(true);
  });
});
