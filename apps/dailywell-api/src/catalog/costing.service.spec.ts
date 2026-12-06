import { CostingService } from './costing.service.js';

describe('CostingService', () => {
  it('calculates BOM cost with yield and waste', () => {
    const cost = CostingService.calculateBomCost([
      {
        purchase_cost_thb: '120',
        pack_to_recipe_qty: '1000',
        qty_per_unit: '100',
        yield_percent: '90',
        waste_percent: '10',
      },
    ]);

    expect(cost).toBeCloseTo(14.6667, 4);
  });

  it('calculates GP percent', () => {
    expect(CostingService.calculateGp(65, 32.7945)).toBe(49.55);
  });

  it('rejects invalid costing values', () => {
    expect(() => CostingService.calculateBomCost([
      {
        purchase_cost_thb: '100', pack_to_recipe_qty: '0', qty_per_unit: '10',
        yield_percent: '90', waste_percent: '0',
      },
    ])).toThrow('Invalid costing values');
  });
});
