import { ExcelValidator } from './excel-validator.js';

describe('ExcelValidator', () => {
  it('blocks duplicate ingredient codes', () => {
    const result = ExcelValidator.validateRows('Ingredients', [
      { item_code: 'ING-001' },
      { item_code: 'ING-001' },
    ]);
    expect(result.valid).toBe(false);
    expect(result.blockErrors[0].ruleId).toBe('VAL-01');
  });

  it('blocks invalid yield and image URL', () => {
    const result = ExcelValidator.validateRows('Ingredients', [
      { item_code: 'ING-002', yield_percent: 101, image_url: 'invalid-path.webp' },
    ]);
    expect(result.valid).toBe(false);
    expect(result.blockErrors.some((issue) => issue.ruleId === 'VAL-08')).toBe(true);
    expect(result.blockErrors.some((issue) => issue.ruleId === 'VAL-34')).toBe(true);
  });

  it('warns for GP below target', () => {
    const result = ExcelValidator.validateRows('Menus', [
      { menu_code: 'MNU-001', target_gp_percent: 40 },
    ]);
    expect(result.valid).toBe(true);
    expect(result.warnings[0].ruleId).toBe('VAL-24');
  });
});
