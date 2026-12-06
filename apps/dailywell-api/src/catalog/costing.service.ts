export interface BomCostRow {
  purchase_cost_thb: string | number;
  pack_to_recipe_qty: string | number;
  qty_per_unit: string | number;
  yield_percent: string | number;
  waste_percent: string | number;
}

export class CostingService {
  static calculateBomCost(rows: BomCostRow[]) {
    const ingredientCost = rows.reduce((sum, row) => {
      const purchaseCost = Number(row.purchase_cost_thb);
      const packQty = Number(row.pack_to_recipe_qty);
      const qty = Number(row.qty_per_unit);
      const yieldPercent = Number(row.yield_percent);
      const wastePercent = Number(row.waste_percent);

      if (packQty <= 0 || yieldPercent <= 0 || yieldPercent > 100 || wastePercent < 0 || wastePercent >= 100) {
        throw new Error('Invalid costing values');
      }

      const yieldAdjusted = purchaseCost / packQty * qty / (yieldPercent / 100);
      const wasteAdjusted = yieldAdjusted * (1 + wastePercent / 100);
      return sum + wasteAdjusted;
    }, 0);

    return Math.round((ingredientCost + Number.EPSILON) * 10000) / 10000;
  }

  static calculateGp(sellingPrice: number, cost: number) {
    if (sellingPrice < 0 || cost < 0) throw new Error('Selling price and cost must be non-negative');
    if (sellingPrice === 0) return 0;
    const gp = (sellingPrice - cost) / sellingPrice * 100;
    return Math.round((gp + Number.EPSILON) * 100) / 100;
  }
}
