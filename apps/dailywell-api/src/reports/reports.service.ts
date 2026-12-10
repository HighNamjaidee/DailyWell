import { BadRequestException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';

interface AuthContext { userCode: string; shopCode: string; role: string; branchCode: string }

@Injectable()
export class ReportsService {
  constructor(private readonly database: DatabaseService) {}

  async dailyDashboard(context: AuthContext, branchCode?: string) {
    if (!['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(context.role)) throw new BadRequestException('Report not available');
    const scope = branchCode && branchCode !== 'ALL' ? branchCode : context.branchCode !== 'ALL' ? context.branchCode : undefined;
    if (context.branchCode !== 'ALL' && scope !== context.branchCode) throw new BadRequestException('Branch outside assigned scope');
    const [sales, schedules] = await Promise.all([
      this.database.query(
        `WITH today_orders AS (
           SELECT order_id, order_code, shop_code, branch_code, net_total_thb
           FROM dailywell.pos_orders
           WHERE shop_code=$1 AND ($2::text IS NULL OR branch_code=$2)
             AND order_status='CONFIRMED' AND is_deleted=FALSE
             AND (confirmed_at AT TIME ZONE 'Asia/Bangkok')::date=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Bangkok')::date
         ), missing_items AS (
           SELECT count(*) AS missing FROM dailywell.pos_order_items i
           JOIN today_orders o ON o.order_id=i.order_id
           WHERE NOT EXISTS (SELECT 1 FROM dailywell.recipe_bom b
             WHERE b.shop_code=o.shop_code AND b.menu_id=i.menu_id AND b.is_deleted=FALSE)
           OR EXISTS (SELECT 1 FROM dailywell.recipe_bom b
             WHERE b.shop_code=o.shop_code AND b.menu_id=i.menu_id AND b.is_deleted=FALSE
               AND NOT EXISTS (SELECT 1 FROM dailywell.stock_movements m
                 WHERE m.shop_code=o.shop_code AND m.branch_code=o.branch_code AND m.reference_code=o.order_code
                   AND m.ingredient_id=b.ingredient_id AND m.is_deleted=FALSE
                   AND m.movement_type=CASE WHEN i.customer_note='PROMO_FREE' THEN 'PROMO_FREE_DEDUCT' ELSE 'SALE_DEDUCT' END
                   AND m.note='BOM deduction for ' || i.menu_id))
         ), costs AS (
           SELECT COALESCE(sum(-m.qty_delta * ing.purchase_cost_thb / NULLIF(ing.pack_to_recipe_qty,0)),0) AS total,
             count(*) FILTER (WHERE ing.ingredient_id IS NULL OR ing.is_deleted OR ing.purchase_cost_thb<=0 OR m.qty_delta>=0) AS invalid
           FROM today_orders o JOIN dailywell.stock_movements m ON m.shop_code=o.shop_code AND m.branch_code=o.branch_code
             AND m.reference_code=o.order_code AND m.movement_type IN ('SALE_DEDUCT','PROMO_FREE_DEDUCT') AND m.is_deleted=FALSE
           LEFT JOIN dailywell.ingredients_catalog ing ON ing.ingredient_id=m.ingredient_id AND ing.shop_code=o.shop_code
         )
         SELECT (SELECT count(*) FROM today_orders) AS order_count,
           (SELECT COALESCE(sum(net_total_thb),0) FROM today_orders) AS net_sales_thb,
           (SELECT count(*) FROM today_orders o WHERE NOT EXISTS (SELECT 1 FROM dailywell.pos_order_items i WHERE i.order_id=o.order_id)) AS empty_orders,
           missing_items.missing, costs.total AS estimated_cost, costs.invalid
         FROM missing_items CROSS JOIN costs`,
        [context.shopCode, scope ?? null],
      ),
      this.database.query(
        `SELECT b.branch_code, s.daily_sales_target_thb, s.bep_daily_thb, s.total_opex_thb, s.operating_days,
           CASE WHEN b.close_time>b.open_time THEN LEAST(1, GREATEST(0,
             EXTRACT(EPOCH FROM ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Bangkok')::time-b.open_time)) /
             NULLIF(EXTRACT(EPOCH FROM (b.close_time-b.open_time)),0))) ELSE NULL END AS elapsed_fraction,
           CURRENT_TIMESTAMP AS as_of
         FROM dailywell.branches b LEFT JOIN dailywell.branch_opex_schedules s
           ON s.shop_code=b.shop_code AND s.branch_code=b.branch_code AND s.is_deleted=FALSE
           AND s.month_no=EXTRACT(MONTH FROM (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Bangkok'))
         WHERE b.shop_code=$1 AND b.is_deleted=FALSE AND ($2::text IS NULL OR b.branch_code=$2)`,
        [context.shopCode, scope ?? null],
      ),
    ]);
    const row = sales.rows[0];
    const netSales = Number(row.net_sales_thb);
    const completeCosts = Number(row.empty_orders) === 0 && Number(row.missing) === 0 && Number(row.invalid) === 0;
    const targetAvailable = schedules.rows.length > 0 && schedules.rows.every((item) => item.daily_sales_target_thb != null && Number(item.daily_sales_target_thb) > 0);
    const bepAvailable = schedules.rows.length > 0 && schedules.rows.every((item) => item.bep_daily_thb != null);
    const timeAvailable = targetAvailable && schedules.rows.every((item) => item.elapsed_fraction != null);
    const opexAvailable = schedules.rows.length > 0 && schedules.rows.every((item) => Number(item.operating_days) > 0 && item.total_opex_thb != null);
    const dailyTarget = targetAvailable ? schedules.rows.reduce((sum, item) => sum + Number(item.daily_sales_target_thb), 0) : null;
    const dailyBep = bepAvailable ? schedules.rows.reduce((sum, item) => sum + Number(item.bep_daily_thb), 0) : null;
    const expectedNow = timeAvailable ? schedules.rows.reduce((sum, item) => sum + Number(item.daily_sales_target_thb) * Number(item.elapsed_fraction), 0) : null;
    const dailyOpex = opexAvailable ? schedules.rows.reduce((sum, item) => sum + Number(item.total_opex_thb) / Number(item.operating_days), 0) : null;
    const estimatedCost = completeCosts ? Number(row.estimated_cost) : null;
    const result = {
      order_count: Number(row.order_count), net_sales_thb: netSales,
      gp_percent: estimatedCost !== null && netSales > 0 ? (netSales - estimatedCost) / netSales * 100 : null,
      daily_bep_thb: dailyBep, daily_target_thb: dailyTarget, target_by_now_thb: expectedNow,
      as_of: schedules.rows[0]?.as_of ?? null,
    };
    if (context.role === 'MANAGER') return result;
    return { ...result, net_profit_before_tax_estimate_thb: estimatedCost !== null && dailyOpex !== null ? netSales - estimatedCost - dailyOpex : null };
  }

  async dailyPerformance(context: AuthContext, branchCode?: string) {
    const scope = branchCode && branchCode !== 'ALL' ? branchCode : context.branchCode !== 'ALL' ? context.branchCode : undefined;
    if (context.branchCode !== 'ALL' && scope !== context.branchCode) {
      throw new BadRequestException('Branch outside assigned scope');
    }

    const result = scope
      ? await this.database.query(
          `SELECT count(*)::int AS order_count,
                  COALESCE(sum(subtotal_thb),0) AS subtotal_thb,
                  COALESCE(sum(discount_thb+pkg_promo_thb),0) AS discount_thb,
                  COALESCE(sum(net_total_thb),0) AS net_sales_thb
           FROM dailywell.pos_orders
           WHERE shop_code=$1 AND branch_code=$2 AND order_status='CONFIRMED'
             AND confirmed_at::date=CURRENT_DATE AND is_deleted=FALSE`,
          [context.shopCode, scope],
        )
      : await this.database.query(
          `SELECT count(*)::int AS order_count,
                  COALESCE(sum(subtotal_thb),0) AS subtotal_thb,
                  COALESCE(sum(discount_thb+pkg_promo_thb),0) AS discount_thb,
                  COALESCE(sum(net_total_thb),0) AS net_sales_thb
           FROM dailywell.pos_orders
           WHERE shop_code=$1 AND order_status='CONFIRMED'
             AND confirmed_at::date=CURRENT_DATE AND is_deleted=FALSE`,
          [context.shopCode],
        );

    return result.rows[0];
  }

  async financial12m(context: AuthContext, branchCode?: string) {
    if (['CASHIER', 'KITCHEN_PREP'].includes(context.role)) {
      throw new BadRequestException('Financial reports are not available for this role');
    }

    const scope = branchCode && branchCode !== 'ALL' ? branchCode : undefined;
    const result = scope
      ? await this.database.query(
          `SELECT fiscal_year, month_no, actual_revenue_thb, actual_cogs_thb,
                  actual_gross_profit_thb, actual_opex_thb, ebitda_thb, ebit_thb,
                  net_cashflow_thb, cumulative_cashflow_thb, reserve_fund_balance_thb
           FROM dailywell.monthly_financial_actuals_and_cashflow
           WHERE shop_code=$1 AND branch_code=$2 AND is_deleted=FALSE
           ORDER BY fiscal_year DESC, month_no`,
          [context.shopCode, scope],
        )
      : await this.database.query(
          `SELECT fiscal_year, month_no,
                  sum(actual_revenue_thb) AS actual_revenue_thb,
                  sum(actual_cogs_thb) AS actual_cogs_thb,
                  sum(actual_gross_profit_thb) AS actual_gross_profit_thb,
                  sum(actual_opex_thb) AS actual_opex_thb,
                  sum(ebitda_thb) AS ebitda_thb,
                  sum(ebit_thb) AS ebit_thb,
                  sum(net_cashflow_thb) AS net_cashflow_thb,
                  sum(cumulative_cashflow_thb) AS cumulative_cashflow_thb,
                  sum(reserve_fund_balance_thb) AS reserve_fund_balance_thb
           FROM dailywell.monthly_financial_actuals_and_cashflow
           WHERE shop_code=$1 AND is_deleted=FALSE
           GROUP BY fiscal_year, month_no
           ORDER BY fiscal_year DESC, month_no`,
          [context.shopCode],
        );

    return result.rows;
  }

  async bepSummary(context: AuthContext, branchCode?: string) {
    if (['CASHIER', 'KITCHEN_PREP'].includes(context.role)) {
      throw new BadRequestException('BEP summary is not available for this role');
    }

    const scope = branchCode && branchCode !== 'ALL' ? branchCode : context.branchCode !== 'ALL' ? context.branchCode : undefined;
    if (context.branchCode !== 'ALL' && scope !== context.branchCode) throw new BadRequestException('Branch outside assigned scope');
    const result = scope
      ? await this.database.query(
          `SELECT branch_code, month_no, month_label, season_type, operating_days,
                  daily_sales_target_thb, monthly_sales_target_thb, cash_opex_thb, depreciation_thb,
                  total_opex_thb, bep_monthly_thb, bep_daily_thb
           FROM dailywell.branch_opex_schedules
           WHERE shop_code=$1 AND branch_code=$2 AND is_deleted=FALSE
           ORDER BY month_no`,
          [context.shopCode, scope],
        )
      : await this.database.query(
              `SELECT month_no, min(month_label) AS month_label,
                CASE WHEN count(DISTINCT season_type)=1 THEN min(season_type) ELSE NULL END AS season_type,
              sum(daily_sales_target_thb) AS daily_sales_target_thb,
                  sum(monthly_sales_target_thb) AS monthly_sales_target_thb,
                  sum(cash_opex_thb) AS cash_opex_thb,
                  sum(depreciation_thb) AS depreciation_thb,
                  sum(total_opex_thb) AS total_opex_thb,
                  sum(bep_monthly_thb) AS bep_monthly_thb,
                  sum(bep_daily_thb) AS bep_daily_thb
           FROM dailywell.branch_opex_schedules
           WHERE shop_code=$1 AND is_deleted=FALSE
           GROUP BY month_no
           ORDER BY month_no`,
          [context.shopCode],
        );

    return result.rows;
  }
}
