import { describe, expect, it } from 'vitest';
import { STAGE_1 } from '../src/data/maps.js';
import { validateMapStage } from '../src/engine/mapValidator.js';

describe('地圖驗證（規格書 7.4）', () => {
  it('第 1 關「祭壇初火」應通過所有地圖驗證規則', () => {
    const res = validateMapStage(STAGE_1);
    expect(res.errors).toEqual([]);
    expect(res.valid).toBe(true);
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
