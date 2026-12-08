import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import pg from 'pg';
import { DatabaseService } from '../database/database.service.js';
import { PromosService } from '../promos/promos.service.js';

interface AuthContext { userCode: string; shopCode: string; role: string; branchCode: string }
interface OrderItemInput { menu_code: string; qty?: number; order_qty?: number; customer_note?: string }

@Injectable()
export class OrdersService {
  constructor(
    private readonly database: DatabaseService,
    private readonly promos: PromosService,
  ) {}

  async createReview(context: AuthContext, body: Record<string, unknown>) {
    const branchCode = String(body.branch_code ?? context.branchCode);
    if (branchCode === 'ALL')
      throw new BadRequestException(
        'Select a branch before creating an order review',
      );
    if (context.branchCode !== 'ALL' && context.branchCode !== branchCode) {
      throw new BadRequestException('Branch outside assigned scope');
    }
    const items = Array.isArray(body.items)
      ? (body.items as OrderItemInput[])
      : [];
    if (!items.length) throw new BadRequestException('items are required');

    return this.database.transaction(async (client) => {
      await this.ensureBranch(client, context.shopCode, branchCode);
      const reviewCode = `REV-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

      const review = await client.query(
        `INSERT INTO dailywell.customer_order_reviews
         (review_code, shop_code, branch_code, member_code, customer_name,
          payment_method, pkg_promo_code, subtotal_thb, discount_thb,
          pkg_promo_thb, net_total_thb, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'DRAFT')
         RETURNING *`,
        [
          reviewCode,
          context.shopCode,
          branchCode,
          body.member_code ?? null,
          body.customer_name ?? 'ลูกค้าทั่วไป',
          body.payment_method ?? 'PROMPTPAY_TRANSFER',
          body.pkg_promo_code ?? null,
          0,
          0,
          0,
          0,
        ],
      );
      const reviewId = Number(review.rows[0].review_id);

      const cart: Array<{
        menuCode: string;
        quantity: number;
        unitPrice: number;
      }> = [];
      let subtotal = 0;
      for (const input of items) {
        const qty = Number(input.qty ?? input.order_qty ?? 1);
        if (!input.menu_code || !Number.isInteger(qty) || qty < 1)
          throw new BadRequestException('Invalid order item');

        const menu = await client.query(
          `SELECT menu_code, menu_name, serving_unit, pos_price_thb
           FROM dailywell.menu_items
           WHERE shop_code = $1 AND menu_code = $2 AND is_active = TRUE AND is_deleted = FALSE`,
          [context.shopCode, input.menu_code],
        );
        if (!menu.rows.length)
          throw new BadRequestException(`Menu not found: ${input.menu_code}`);

        const row = menu.rows[0] as Record<string, unknown>;
        const price = Number(row.pos_price_thb);
        const lineTotal = price * qty;
        subtotal += lineTotal;
        cart.push({
          menuCode: input.menu_code,
          quantity: qty,
          unitPrice: price,
        });

        await client.query(
          `INSERT INTO dailywell.customer_order_review_items
           (review_id, menu_code, menu_name, serving_unit, unit_price_thb,
            order_qty, customer_note, review_action, line_total_thb)
           VALUES ($1,$2,$3,$4,$5,$6,$7,'KEEP',$8)`,
          [
            reviewId,
            input.menu_code,
            row.menu_name,
            row.serving_unit,
            price,
            qty,
            input.customer_note ?? null,
            lineTotal,
          ],
        );
      }

      const promotion = await this.promos.evaluate(
        context,
        { branch_code: branchCode, cart },
        client,
      );
      const pkgPromo = Number(promotion.discount);
      const netTotal = Math.max(0, subtotal - pkgPromo);

      await client.query(
        `UPDATE dailywell.customer_order_reviews
         SET subtotal_thb=$1, discount_thb=$2, pkg_promo_thb=$3, net_total_thb=$4, updated_at=NOW()
         WHERE review_id=$5`,
        [subtotal, 0, pkgPromo, netTotal, reviewId],
      );

      return {
        review_id: reviewId,
        review_code: reviewCode,
        branch_code: branchCode,
        subtotal,
        discount: 0,
        pkg_promo_thb: pkgPromo,
        net_total_thb: netTotal,
        promotions: promotion.promotions,
      };
    });
  }

  async patchReviewItem(
    context: AuthContext,
    reviewId: number,
    itemId: number,
    body: Record<string, unknown>,
  ) {
    const action = String(body.action ?? body.review_action ?? 'KEEP');
    if (!['KEEP', 'EDIT_QTY', 'REMOVE'].includes(action))
      throw new BadRequestException('Invalid review action');

    const qty =
      body.order_qty === undefined ? undefined : Number(body.order_qty);
    if (action === 'EDIT_QTY' && (!Number.isInteger(qty) || Number(qty) < 1)) {
      throw new BadRequestException('Invalid order quantity');
    }

    const result = await this.database.query(
      `UPDATE dailywell.customer_order_review_items i
       SET review_action=$1,
           order_qty=CASE WHEN $1='REMOVE' THEN 0 ELSE COALESCE($2, i.order_qty) END,
           updated_at=NOW(),
           line_total_thb=CASE WHEN $1='REMOVE' THEN 0 ELSE i.unit_price_thb*COALESCE($2,i.order_qty) END
       FROM dailywell.customer_order_reviews r
       WHERE i.review_id=r.review_id AND i.review_item_id=$3 AND r.review_id=$4
         AND r.shop_code=$5 AND r.status='DRAFT' AND r.is_deleted=FALSE
         AND ($6='ALL' OR r.branch_code=$6)
       RETURNING i.*`,
      [
        action,
        qty ?? null,
        itemId,
        reviewId,
        context.shopCode,
        context.branchCode,
      ],
    );
    if (!result.rows.length)
      throw new BadRequestException('Review item not found');
    return result.rows[0];
  }

  async confirmReview(context: AuthContext, reviewId: number) {
    return this.database.transaction(async (client) => {
      const review = await client.query(
        `SELECT * FROM dailywell.customer_order_reviews
       WHERE review_id=$1 AND shop_code=$2 AND status='DRAFT' AND is_deleted=FALSE
       FOR UPDATE`,
        [reviewId, context.shopCode],
      );
      if (!review.rows.length)
        throw new BadRequestException(
          'Order review not found or already confirmed',
        );

      const row = review.rows[0] as Record<string, unknown>;
      const branchCode = String(row.branch_code);
      if (context.branchCode !== 'ALL' && context.branchCode !== branchCode) {
        throw new BadRequestException('Branch outside assigned scope');
      }

      const items = await client.query(
        `SELECT review_item_id, menu_code, menu_name, serving_unit, unit_price_thb,
              order_qty, customer_note, review_action
       FROM dailywell.customer_order_review_items
       WHERE review_id=$1`,
        [reviewId],
      );

      const paidItems = items.rows
        .filter(
          (item: Record<string, unknown>) => item.review_action !== 'REMOVE',
        )
        .map((item: Record<string, unknown>) => ({
          menu_code: String(item.menu_code),
          qty:
            item.review_action === 'EDIT_QTY'
              ? Number(item.order_qty)
              : Number(item.order_qty),
          customer_note: item.customer_note ? String(item.customer_note) : null,
        }));

      if (!paidItems.length)
        throw new BadRequestException('No items to confirm');

      const result = await this.createPosOrderInTransaction(client, context, {
        branch_code: branchCode,
        member_code: row.member_code,
        customer_name: row.customer_name,
        payment_method: row.payment_method,
        items: paidItems,
      });

      await client.query(
        `UPDATE dailywell.customer_order_reviews
       SET status='CONFIRMED', confirmed_at=NOW(), updated_at=NOW()
       WHERE review_id=$1 AND shop_code=$2`,
        [reviewId, context.shopCode],
      );
      return result;
    });
  }

  async createPosOrder(context: AuthContext, body: Record<string, unknown>) {
    return this.database.transaction((client) =>
      this.createPosOrderInTransaction(client, context, body),
    );
  }

  private async createPosOrderInTransaction(
    client: pg.PoolClient,
    context: AuthContext,
    body: Record<string, unknown>,
  ) {
    const branchCode = String(body.branch_code ?? context.branchCode);
    if (branchCode === 'ALL') throw new BadRequestException('Select a branch');
    if (context.branchCode !== 'ALL' && context.branchCode !== branchCode) {
      throw new BadRequestException('Branch outside assigned scope');
    }

    const inputs = Array.isArray(body.items)
      ? (body.items as OrderItemInput[])
      : [];
    if (!inputs.length) throw new BadRequestException('items are required');

    await this.ensureBranch(client, context.shopCode, branchCode);

    let subtotal = 0;
    const cart: Array<{
      menuCode: string;
      quantity: number;
      unitPrice: number;
    }> = [];
    const normalized: Array<{
      menuCode: string;
      menuName: string;
      servingUnit: string;
      qty: number;
      price: number;
      note: string | null;
    }> = [];

    for (const input of inputs) {
      const qty = Number(input.qty ?? input.order_qty ?? 1);
      if (!input.menu_code || !Number.isInteger(qty) || qty < 1)
        throw new BadRequestException('Invalid order item');

      const menu = await client.query(
        `SELECT menu_code, menu_name, serving_unit, pos_price_thb
           FROM dailywell.menu_items
           WHERE shop_code=$1 AND menu_code=$2 AND is_active=TRUE AND is_deleted=FALSE`,
        [context.shopCode, input.menu_code],
      );
      if (!menu.rows.length)
        throw new BadRequestException(`Menu not found: ${input.menu_code}`);

      const row = menu.rows[0] as Record<string, unknown>;
      const price = Number(row.pos_price_thb);
      subtotal += price * qty;
      cart.push({ menuCode: input.menu_code, quantity: qty, unitPrice: price });
      normalized.push({
        menuCode: input.menu_code,
        menuName: String(row.menu_name),
        servingUnit: String(row.serving_unit),
        qty,
        price,
        note: input.customer_note ?? null,
      });
    }

    const promotion = await this.promos.evaluate(
      context,
      { branch_code: branchCode, cart },
      client,
    );
    const pkgPromo = Number(promotion.discount);
    const netTotal = PromoEvaluatorNet(subtotal, pkgPromo);

    const orderCode = `POS-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const order = await client.query(
      `INSERT INTO dailywell.pos_orders
         (order_code, shop_code, branch_code, member_code, customer_name,
          payment_method, transfer_status, transfer_ref_no, subtotal_thb,
          discount_thb, pkg_promo_thb, net_total_thb, order_status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'CONFIRMED')
         RETURNING *`,
      [
        orderCode,
        context.shopCode,
        branchCode,
        body.member_code ?? null,
        body.customer_name ?? 'ลูกค้าทั่วไป',
        body.payment_method ?? 'CASH',
        body.transfer_status ?? (body.payment_method === 'PROMPTPAY_TRANSFER' ? 'PENDING_TRANSFER' : 'NOT_APPLICABLE'),
        body.transfer_ref_no ?? null,
        subtotal,
        0,
        pkgPromo,
        netTotal,
      ],
    );
    const orderId = Number(order.rows[0].order_id);

    for (const item of normalized) {
      await client.query(
        `INSERT INTO dailywell.pos_order_items
           (order_id, menu_code, menu_name, serving_unit, unit_price_thb, qty,
            customer_note, line_total_thb)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          orderId,
          item.menuCode,
          item.menuName,
          item.servingUnit,
          item.price,
          item.qty,
          item.note,
          item.price * item.qty,
        ],
      );
      await this.deductBom(
        client,
        context,
        branchCode,
        item.menuCode,
        item.qty,
        'SALE_DEDUCT',
        orderCode,
      );
    }

    for (const freeLine of promotion.promotions.flatMap(
      (promo) => promo.freeLines,
    )) {
      await client.query(
        `INSERT INTO dailywell.pos_order_items
           (order_id, menu_code, menu_name, serving_unit, unit_price_thb, qty,
            customer_note, line_total_thb)
           SELECT $1, menu_code, menu_name, serving_unit, 0, $2,
                  'PROMO_FREE', 0
           FROM dailywell.menu_items
           WHERE shop_code=$3 AND menu_code=$4 AND is_deleted=FALSE`,
        [orderId, freeLine.quantity, context.shopCode, freeLine.menuCode],
      );
      await this.deductBom(
        client,
        context,
        branchCode,
        freeLine.menuCode,
        freeLine.quantity,
        'PROMO_FREE_DEDUCT',
        orderCode,
      );
    }

    return {
      order_id: orderId,
      order_code: orderCode,
      branch_code: branchCode,
      subtotal,
      discount: 0,
      pkg_promo_thb: pkgPromo,
      net_total_thb: netTotal,
      promotions: promotion.promotions,
    };
  }

  async openShift(context: AuthContext, body: Record<string, unknown>) {
    const branchCode = String(body.branch_code ?? context.branchCode);
    if (branchCode === 'ALL') throw new BadRequestException('Select a branch');
    if (context.branchCode !== 'ALL' && context.branchCode !== branchCode) {
      throw new BadRequestException('Branch outside assigned scope');
    }

    const openingCash = Number(body.opening_cash_thb ?? 0);
    if (!Number.isFinite(openingCash) || openingCash < 0)
      throw new BadRequestException('Invalid opening cash');

    const branch = await this.database.query(
      'SELECT branch_code FROM dailywell.branches WHERE shop_code=$1 AND branch_code=$2 AND is_deleted=FALSE',
      [context.shopCode, branchCode],
    );
    if (!branch.rows.length) throw new BadRequestException('Branch not found');

    const existing = await this.database.query(
      `SELECT shift_id FROM dailywell.pos_shifts
       WHERE shop_code=$1 AND branch_code=$2 AND status='OPEN' AND is_deleted=FALSE`,
      [context.shopCode, branchCode],
    );
    if (existing.rows.length)
      throw new BadRequestException('An open shift already exists');

    const shiftCode = `SHIFT-${branchCode}-${Date.now()}`;
    const result = await this.database.query(
      `INSERT INTO dailywell.pos_shifts
       (shift_code, shop_code, branch_code, opened_by_user, opening_cash_thb, status)
       VALUES ($1,$2,$3,$4,$5,'OPEN') RETURNING *`,
      [shiftCode, context.shopCode, branchCode, context.userCode, openingCash],
    );
    return result.rows[0];
  }

  async currentShift(context: AuthContext) {
    if (!context.branchCode || context.branchCode === 'ALL') {
      throw new BadRequestException('POS session must be bound to a branch');
    }
    const result = await this.database.query(
      `SELECT s.shift_id, s.shift_code, s.branch_code, s.status, s.opened_at, s.opened_by_user,
              u.full_name AS opened_by_name
       FROM dailywell.pos_shifts s
       LEFT JOIN dailywell.users u ON u.user_code=s.opened_by_user
       WHERE s.shop_code=$1 AND s.branch_code=$2
         AND s.status='OPEN' AND s.is_deleted=FALSE
       ORDER BY s.opened_at DESC
       LIMIT 1`,
      [context.shopCode, context.branchCode],
    );
    return result.rows[0] ?? null;
  }

  async closeShift(
    context: AuthContext,
    shiftId: number,
    closingCash?: number,
  ) {
    const shift = await this.database.query(
      `SELECT * FROM dailywell.pos_shifts
       WHERE shift_id=$1 AND shop_code=$2 AND status='OPEN' AND is_deleted=FALSE
         AND ($3='ALL' OR branch_code=$3)
       FOR UPDATE`,
      [shiftId, context.shopCode, context.branchCode],
    );
    if (!shift.rows.length)
      throw new BadRequestException('Open shift not found');

    const row = shift.rows[0] as Record<string, unknown>;
    const branchCode = String(row.branch_code);
    const aggregate = await this.database.query(
      `SELECT
         count(*)::int AS total_orders_count,
         COALESCE(sum(subtotal_thb),0) AS gross_sales_thb,
         COALESCE(sum(discount_thb+pkg_promo_thb),0) AS discount_total_thb,
         COALESCE(sum(net_total_thb),0) AS net_sales_thb,
         COALESCE(sum(CASE WHEN payment_method='CASH' THEN net_total_thb ELSE 0 END),0) AS cash_sales_thb,
         COALESCE(sum(CASE WHEN payment_method='PROMPTPAY_TRANSFER' THEN net_total_thb ELSE 0 END),0) AS transfer_sales_thb,
         COALESCE(sum(CASE WHEN payment_method='PACKAGE_PASS' THEN net_total_thb ELSE 0 END),0) AS package_redeem_thb
       FROM dailywell.pos_orders
       WHERE shop_code=$1 AND branch_code=$2 AND shift_id=$3
         AND order_status='CONFIRMED' AND is_deleted=FALSE`,
      [context.shopCode, branchCode, shiftId],
    );

    const zReportCode = `Z-${branchCode}-${Date.now()}`;
    const zResult = await this.database.transaction(async (client) => {
      await client.query(
        `UPDATE dailywell.pos_shifts
         SET status='CLOSED', closed_by_user=$1, closing_cash_thb=$2, closed_at=NOW()
         WHERE shift_id=$3 AND shop_code=$4`,
        [context.userCode, closingCash ?? 0, shiftId, context.shopCode],
      );

      const sums = aggregate.rows[0] as Record<string, unknown>;
      const z = await client.query(
        `INSERT INTO dailywell.shift_z_reports
         (z_report_code, shift_id, shop_code, branch_code, total_orders_count,
          gross_sales_thb, discount_total_thb, net_sales_thb, cash_sales_thb,
          transfer_sales_thb, package_redeem_thb)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         RETURNING *`,
        [
          zReportCode,
          shiftId,
          context.shopCode,
          branchCode,
          Number(sums.total_orders_count),
          Number(sums.gross_sales_thb),
          Number(sums.discount_total_thb),
          Number(sums.net_sales_thb),
          Number(sums.cash_sales_thb),
          Number(sums.transfer_sales_thb),
          Number(sums.package_redeem_thb),
        ],
      );
      return z.rows[0];
    });
    return zResult;
  }

  async getZReport(context: AuthContext, shiftId: number) {
    const result = await this.database.query(
      `SELECT z.*, s.opening_cash_thb, s.closing_cash_thb, s.opened_at, s.closed_at
       FROM dailywell.shift_z_reports z
       JOIN dailywell.pos_shifts s ON s.shift_id=z.shift_id
       WHERE z.shift_id=$1 AND z.shop_code=$2 AND z.is_deleted=FALSE
         AND ($3='ALL' OR z.branch_code=$3)`,
      [shiftId, context.shopCode, context.branchCode],
    );
    if (!result.rows.length)
      throw new BadRequestException('Z-Report not found');
    return result.rows[0];
  }

  async transferAlert(
    context: AuthContext,
    body: Record<string, unknown>,
    orderId?: number,
  ) {
    const branchCode = String(body.branch_code ?? context.branchCode);
    if (branchCode === 'ALL') throw new BadRequestException('Select a branch');
    this.scopedBranch(context, branchCode);
    const branch = await this.database.query(
      'SELECT branch_code FROM dailywell.branches WHERE shop_code=$1 AND branch_code=$2 AND is_deleted=FALSE',
      [context.shopCode, branchCode],
    );
    if (!branch.rows.length) throw new BadRequestException('Branch not found');

    let orderCode = body.order_code ? String(body.order_code) : null;
    if (orderId) {
      const order = await this.database.query(
        `SELECT order_code FROM dailywell.pos_orders
         WHERE order_id=$1 AND shop_code=$2 AND branch_code=$3`,
        [orderId, context.shopCode, branchCode],
      );
      if (!order.rows.length) throw new BadRequestException('Order not found');
      orderCode = String(order.rows[0].order_code);
    }

    const amount = Number(body.amount_thb);
    if (!Number.isFinite(amount) || amount < 0)
      throw new BadRequestException('Invalid transfer amount');

    const result = await this.database.query(
      `INSERT INTO dailywell.transfer_alert_logs
       (shop_code, branch_code, order_code, account_rule_id, account_summary,
        transfer_ref_no, amount_thb, transfer_received_at, sound_played, created_by_user)
       VALUES ($1,$2,$3,$4,$5,$6,$7,NOW(),$8,$9) RETURNING *`,
      [
        context.shopCode,
        branchCode,
        orderCode,
        body.account_rule_id ?? null,
        String(body.account_summary ?? 'PromptPay transfer'),
        body.transfer_ref_no ?? null,
        amount,
        body.sound_played ?? true,
        context.userCode,
      ],
    );
    return result.rows[0];
  }

  async getTransferAlerts(context: AuthContext, branchCode?: string) {
    const scopedBranch = this.scopedBranch(context, branchCode);
    const result = scopedBranch
      ? await this.database.query(
          `SELECT * FROM dailywell.transfer_alert_logs
           WHERE shop_code=$1 AND branch_code=$2 AND is_deleted=FALSE
           ORDER BY transfer_received_at DESC, alert_id DESC`,
          [context.shopCode, scopedBranch],
        )
      : await this.database.query(
          `SELECT * FROM dailywell.transfer_alert_logs
           WHERE shop_code=$1 AND is_deleted=FALSE
           ORDER BY transfer_received_at DESC, alert_id DESC`,
          [context.shopCode],
        );
    return result.rows;
  }

  async clearTransferAlerts(context: AuthContext) {
    await this.database.query(
      `UPDATE dailywell.transfer_alert_logs
       SET is_deleted=TRUE, deleted_at=NOW(), deleted_by=$1
      WHERE shop_code=$2 AND is_deleted=FALSE AND ($3='ALL' OR branch_code=$3)`,
      [context.userCode, context.shopCode, context.branchCode],
    );
    return { cleared: true };
  }

  async kitchenOrders(context: AuthContext, branchCode?: string) {
    const scopedBranch = this.scopedBranch(context, branchCode);
    const result = await this.database.query(
      `SELECT o.order_id, o.order_code, o.branch_code, o.confirmed_at, o.prep_status,
              COALESCE(json_agg(json_build_object('menu_name', i.menu_name, 'serving_unit', i.serving_unit,
                'qty', i.qty, 'customer_note', i.customer_note) ORDER BY i.order_item_id)
                FILTER (WHERE i.order_item_id IS NOT NULL), '[]'::json) AS items
       FROM dailywell.pos_orders o
       LEFT JOIN dailywell.pos_order_items i ON i.order_id=o.order_id
       WHERE o.shop_code=$1 AND ($2::text IS NULL OR o.branch_code=$2)
         AND o.order_status='CONFIRMED' AND o.is_deleted=FALSE AND o.prep_status<>'COMPLETED'
       GROUP BY o.order_id ORDER BY o.confirmed_at, o.order_id LIMIT 100`,
      [context.shopCode, scopedBranch ?? null],
    );
    return result.rows;
  }

  async updateKitchenOrder(context: AuthContext, orderId: number, expectedStatus?: string, status?: string) {
    const transitions: Record<string, string> = { PENDING: 'PREPARING', PREPARING: 'READY', READY: 'COMPLETED' };
    if (!Number.isSafeInteger(orderId) || orderId <= 0 || !expectedStatus || transitions[expectedStatus] !== status) throw new BadRequestException('Invalid preparation status transition');
    const scopedBranch = this.scopedBranch(context);
    const result = await this.database.query(
      `UPDATE dailywell.pos_orders SET prep_status=$1, updated_at=NOW()
       WHERE order_id=$2 AND shop_code=$3 AND ($4::text IS NULL OR branch_code=$4)
         AND prep_status=$5 AND order_status='CONFIRMED' AND is_deleted=FALSE
       RETURNING order_id, prep_status`,
      [status, orderId, context.shopCode, scopedBranch ?? null, expectedStatus],
    );
    if (!result.rows.length) throw new BadRequestException('Order not found or preparation status changed');
    return result.rows[0];
  }

  async recentConfirmedOrders(context: AuthContext, branchCode?: string) {
    const scopedBranch = this.scopedBranch(context, branchCode);
    const result = await this.database.query(
      `SELECT order_code, branch_code, customer_name, payment_method, net_total_thb, confirmed_at
       FROM dailywell.pos_orders
       WHERE shop_code=$1 AND ($2::text IS NULL OR branch_code=$2)
         AND order_status='CONFIRMED' AND confirmed_at::date=CURRENT_DATE AND is_deleted=FALSE
       ORDER BY confirmed_at DESC, order_id DESC LIMIT 10`,
      [context.shopCode, scopedBranch ?? null],
    );
    return result.rows;
  }

  async exportConfirmedCsv(context: AuthContext, branchCode?: string) {
    const scopedBranch = this.scopedBranch(context, branchCode);
    const result = scopedBranch
      ? await this.database.query(
          `SELECT to_char(confirmed_at, 'HH24:MI:SS') AS time, order_code, branch_code,
                  customer_name, payment_method, net_total_thb
           FROM dailywell.pos_orders
           WHERE shop_code=$1 AND branch_code=$2 AND order_status='CONFIRMED'
             AND confirmed_at::date=CURRENT_DATE AND is_deleted=FALSE
           ORDER BY confirmed_at DESC`,
          [context.shopCode, scopedBranch],
        )
      : await this.database.query(
          `SELECT to_char(confirmed_at, 'HH24:MI:SS') AS time, order_code, branch_code,
                  customer_name, payment_method, net_total_thb
           FROM dailywell.pos_orders
           WHERE shop_code=$1 AND order_status='CONFIRMED'
             AND confirmed_at::date=CURRENT_DATE AND is_deleted=FALSE
           ORDER BY confirmed_at DESC`,
          [context.shopCode],
        );

    const escape = (value: unknown) =>
      `"${String(value ?? '').replace(/"/g, '""')}"`;
    const header =
      'time,order_code,branch_code,customer_name,payment_method,net_total_thb';
    const lines = result.rows.map((row: Record<string, unknown>) =>
      [
        row.time,
        row.order_code,
        row.branch_code,
        row.customer_name,
        row.payment_method,
        row.net_total_thb,
      ]
        .map(escape)
        .join(','),
    );
    return '\uFEFF' + [header, ...lines].join('\r\n');
  }

  async voidOrder(context: AuthContext, orderId: number, reason?: string) {
    const result = await this.database.query(
      `UPDATE dailywell.pos_orders SET order_status='VOIDED', void_reason=$1, updated_at=NOW()
       WHERE order_id=$2 AND shop_code=$3 AND order_status='CONFIRMED'
        AND ($4='ALL' OR branch_code=$4)
       RETURNING *`,
      [
        reason ?? 'No reason provided',
        orderId,
        context.shopCode,
        context.branchCode,
      ],
    );
    if (!result.rows.length)
      throw new BadRequestException('Confirmed order not found');
    return result.rows[0];
  }

  private async ensureBranch(
    client: pg.PoolClient,
    shopCode: string,
    branchCode: string,
  ) {
    const result = await client.query(
      `SELECT branch_code FROM dailywell.branches
       WHERE shop_code=$1 AND branch_code=$2 AND is_deleted=FALSE`,
      [shopCode, branchCode],
    );
    if (!result.rows.length) throw new BadRequestException('Branch not found');
  }

  private scopedBranch(
    context: AuthContext,
    requested?: string,
  ): string | undefined {
    if (context.branchCode === 'ALL')
      return requested && requested !== 'ALL' ? requested : undefined;
    if (requested && requested !== 'ALL' && requested !== context.branchCode) {
      throw new ForbiddenException('Branch outside assigned scope');
    }
    return context.branchCode;
  }

  private async deductBom(
    client: pg.PoolClient,
    context: AuthContext,
    branchCode: string,
    menuCode: string,
    quantity: number,
    movementType: 'SALE_DEDUCT' | 'PROMO_FREE_DEDUCT',
    referenceCode: string,
  ) {
    const bom = await client.query(
      `SELECT b.item_code, b.qty_per_unit, b.waste_percent,
              i.pack_to_recipe_qty, i.yield_percent
       FROM dailywell.recipe_bom b
       JOIN dailywell.ingredients_catalog i ON i.item_code=b.item_code
       WHERE b.shop_code=$1 AND b.menu_code=$2 AND b.is_deleted=FALSE`,
      [context.shopCode, menuCode],
    );

    for (const row of bom.rows as Array<Record<string, unknown>>) {
      const yieldPercent = Number(row.yield_percent);
      const wastePercent = Number(row.waste_percent);
      const qty =
        (Number(row.qty_per_unit) * quantity * (1 + wastePercent / 100)) /
        (yieldPercent / 100);

      const inventory = await client.query(
        `SELECT on_hand_recipe_qty FROM dailywell.branch_inventory
         WHERE shop_code=$1 AND branch_code=$2 AND item_code=$3
         FOR UPDATE`,
        [context.shopCode, branchCode, String(row.item_code)],
      );
      const onHand = Number(inventory.rows[0]?.on_hand_recipe_qty ?? 0);
      if (onHand < qty)
        throw new BadRequestException(`Insufficient stock: ${row.item_code}`);

      await client.query(
        `UPDATE dailywell.branch_inventory
         SET on_hand_recipe_qty=on_hand_recipe_qty-$1, updated_at=NOW()
         WHERE shop_code=$2 AND branch_code=$3 AND item_code=$4`,
        [qty, context.shopCode, branchCode, String(row.item_code)],
      );
      await client.query(
        `INSERT INTO dailywell.stock_movements
         (shop_code, branch_code, item_code, movement_type, qty_delta,
          reference_code, note, actor_user_code)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          context.shopCode,
          branchCode,
          String(row.item_code),
          movementType,
          -qty,
          referenceCode,
          `BOM deduction for ${menuCode}`,
          context.userCode,
        ],
      );
    }
  }
}

function PromoEvaluatorNet(subtotal: number, discount: number) {
  return Math.max(0, Math.round((subtotal - discount + Number.EPSILON) * 100) / 100);
}
