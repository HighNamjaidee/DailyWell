import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import pg from 'pg';
import { createHash } from 'node:crypto';
import { DatabaseService } from '../database/database.service.js';
import { PromosService } from '../promos/promos.service.js';
import { decryptSecret } from '../common/secret-encryption.js';
import { nextRunningCode } from '../common/running-numbers.js';

interface AuthContext { userCode: string; shopCode: string; role: string; branchCode: string }
interface OrderItemInput { menu_id: string; qty?: number; order_qty?: number; customer_note?: string; order_type?: string }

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
    const paymentMethod = this.parsePaymentMethod(body.payment_method);
    const orderType = this.parseOrderType(body.order_type);
    const deliveryPlatform = this.parseDeliveryPlatform(body.delivery_platform);
    const redeemPoints = body.redeem_points === true;
    const cashReceived = this.parseCashReceived(body.cash_received_thb);

    return this.database.transaction(async (client) => {
      await this.ensureBranch(client, context.shopCode, branchCode);
      const memberId = await this.resolveMemberId(client, context.shopCode, body.member_id);
      const member = memberId
        ? await this.getMemberForOrder(client, context.shopCode, memberId, false)
        : null;

      const review = await client.query(
        `INSERT INTO dailywell.customer_order_reviews
         (shop_code, branch_code, member_id, customer_name,
          payment_method, pkg_promo_code, subtotal_thb, discount_thb,
          pkg_promo_thb, net_total_thb, status, redeem_points, order_type,
          delivery_platform, cash_received_thb)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'DRAFT',$11,$12,$13,$14)
         RETURNING *`,
        [
          context.shopCode,
          branchCode,
          memberId,
          body.customer_name ?? 'ลูกค้าทั่วไป',
          paymentMethod,
          body.pkg_promo_code ?? null,
          0,
          0,
          0,
          0,
          redeemPoints,
          orderType,
          deliveryPlatform,
          paymentMethod === 'CASH' ? cashReceived : null,
        ],
      );
      const reviewId = Number(review.rows[0].review_id);

      const cart: Array<{
        menuId: string;
        quantity: number;
        unitPrice: number;
      }> = [];
      let subtotal = 0;
      for (const input of items) {
        const qty = Number(input.qty ?? input.order_qty ?? 1);
        if (!input.menu_id || !/^[1-9][0-9]*$/.test(input.menu_id) || !Number.isInteger(qty) || qty < 1)
          throw new BadRequestException('Invalid order item');

        const menu = await client.query(
          `SELECT menu_id, menu_name, serving_unit, pos_price_thb
           FROM dailywell.menu_items
           WHERE shop_code = $1 AND menu_id = $2 AND is_active = TRUE AND is_deleted = FALSE`,
          [context.shopCode, input.menu_id],
        );
        if (!menu.rows.length)
          throw new BadRequestException('Menu not found');

        const row = menu.rows[0] as Record<string, unknown>;
        const price = Number(row.pos_price_thb);
        const lineTotal = price * qty;
        subtotal += lineTotal;
        cart.push({
          menuId: input.menu_id,
          quantity: qty,
          unitPrice: price,
        });

        await client.query(
          `INSERT INTO dailywell.customer_order_review_items
           (review_id, menu_id, menu_name, serving_unit, unit_price_thb,
            order_qty, customer_note, review_action, line_total_thb, order_type)
           VALUES ($1,$2,$3,$4,$5,$6,$7,'KEEP',$8,$9)`,
          [
            reviewId,
            input.menu_id,
            row.menu_name,
            row.serving_unit,
            price,
            qty,
            input.customer_note ?? null,
            lineTotal,
            this.parseOrderType(input.order_type ?? orderType),
          ],
        );
      }

      const manualDiscount = this.parseManualDiscount(body.manual_discount_thb, subtotal);
      const manualOnly = manualDiscount > 0;
      if (manualOnly && redeemPoints) {
        throw new BadRequestException('Manual discounts cannot be combined with point redemption');
      }
      const promotion = manualOnly
        ? { discount: 0, promotions: [] }
        : await this.promos.evaluate(
          context,
          { branch_code: branchCode, cart },
          client,
        );
      const pkgPromo = Number(promotion.discount);
      const memberDiscount = !manualOnly && member
        ? this.getMemberDiscount(subtotal, member.tier_code)
        : 0;
      if (redeemPoints && (!member || Number(member.points_balance) < 100)) {
        throw new BadRequestException('Member needs at least 100 points to redeem');
      }
      const redeemDiscount = !manualOnly && redeemPoints ? 20 : 0;
      const discount = memberDiscount + redeemDiscount + manualDiscount;
      const netTotal = PromoEvaluatorNet(subtotal, discount + pkgPromo);
      const cashChange = paymentMethod === 'CASH' && cashReceived !== null
        ? Math.max(0, cashReceived - netTotal)
        : null;
      if (paymentMethod === 'CASH' && cashReceived !== null && cashReceived < netTotal) {
        throw new BadRequestException('Cash received is less than the order total');
      }

      await client.query(
        `UPDATE dailywell.customer_order_reviews
         SET subtotal_thb=$1, discount_thb=$2, pkg_promo_thb=$3,
             net_total_thb=$4, cash_change_thb=$5, manual_discount_thb=$6,
             updated_at=NOW()
         WHERE review_id=$7`,
        [subtotal, discount, pkgPromo, netTotal, cashChange, manualDiscount, reviewId],
      );

      return {
        review_id: reviewId,
        branch_code: branchCode,
        subtotal,
        discount,
        member_discount_thb: memberDiscount,
        points_discount_thb: redeemDiscount,
        manual_discount_thb: manualDiscount,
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
        `SELECT review_item_id, menu_id, menu_name, serving_unit, unit_price_thb,
              order_qty, customer_note, review_action, order_type
       FROM dailywell.customer_order_review_items
       WHERE review_id=$1`,
        [reviewId],
      );

      const paidItems = items.rows
        .filter(
          (item: Record<string, unknown>) => item.review_action !== 'REMOVE',
        )
        .map((item: Record<string, unknown>) => ({
          menu_id: String(item.menu_id),
          qty:
            item.review_action === 'EDIT_QTY'
              ? Number(item.order_qty)
              : Number(item.order_qty),
          customer_note: item.customer_note ? String(item.customer_note) : null,
          order_type: String(item.order_type),
        }));

      if (!paidItems.length)
        throw new BadRequestException('No items to confirm');

      const result = await this.createPosOrderInTransaction(client, context, {
        branch_code: branchCode,
        member_id: row.member_id,
        customer_name: row.customer_name,
        payment_method: row.payment_method,
        manual_discount_thb: row.manual_discount_thb,
        redeem_points: row.redeem_points,
        order_type: row.order_type,
        delivery_platform: row.delivery_platform,
        cash_received_thb: row.cash_received_thb,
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
    const paymentMethod = this.parsePaymentMethod(body.payment_method ?? 'CASH');
    const orderType = this.parseOrderType(body.order_type);
    const deliveryPlatform = this.parseDeliveryPlatform(body.delivery_platform);
    const redeemPoints = body.redeem_points === true;
    const cashReceived = this.parseCashReceived(body.cash_received_thb);

    await this.ensureBranch(client, context.shopCode, branchCode);

    let subtotal = 0;
    const cart: Array<{
      menuId: string;
      quantity: number;
      unitPrice: number;
    }> = [];
    const normalized: Array<{
      menuId: string;
      menuName: string;
      servingUnit: string;
      qty: number;
      price: number;
      note: string | null;
      orderType: string;
    }> = [];

    for (const input of inputs) {
      const qty = Number(input.qty ?? input.order_qty ?? 1);
      if (!input.menu_id || !/^[1-9][0-9]*$/.test(input.menu_id) || !Number.isInteger(qty) || qty < 1)
        throw new BadRequestException('Invalid order item');

      const menu = await client.query(
        `SELECT menu_id, menu_name, serving_unit, pos_price_thb
           FROM dailywell.menu_items
           WHERE shop_code=$1 AND menu_id=$2 AND is_active=TRUE AND is_deleted=FALSE`,
        [context.shopCode, input.menu_id],
      );
      if (!menu.rows.length)
        throw new BadRequestException('Menu not found');

      const row = menu.rows[0] as Record<string, unknown>;
      const price = Number(row.pos_price_thb);
      subtotal += price * qty;
      cart.push({ menuId: input.menu_id, quantity: qty, unitPrice: price });
      normalized.push({
        menuId: input.menu_id,
        menuName: String(row.menu_name),
        servingUnit: String(row.serving_unit),
        qty,
        price,
        note: input.customer_note ?? null,
        orderType: this.parseOrderType(input.order_type ?? orderType),
      });
    }

    const manualDiscount = this.parseManualDiscount(body.manual_discount_thb, subtotal);
    const manualOnly = manualDiscount > 0;
    if (manualOnly && redeemPoints) {
      throw new BadRequestException('Manual discounts cannot be combined with point redemption');
    }
    const promotion = manualOnly
      ? { discount: 0, promotions: [] }
      : await this.promos.evaluate(
        context,
        { branch_code: branchCode, cart },
        client,
      );
    const pkgPromo = Number(promotion.discount);
    const memberId = await this.resolveMemberId(client, context.shopCode, body.member_id);
    const member = memberId
      ? await this.getMemberForOrder(client, context.shopCode, memberId, true)
      : null;
    if (redeemPoints && (!member || Number(member.points_balance) < 100)) {
      throw new BadRequestException('Member needs at least 100 points to redeem');
    }
    const memberDiscount = !manualOnly && member
      ? this.getMemberDiscount(subtotal, member.tier_code)
      : 0;
    const pointsDiscount = !manualOnly && redeemPoints ? 20 : 0;
    const discount = memberDiscount + pointsDiscount + manualDiscount;
    const netTotal = PromoEvaluatorNet(subtotal, discount + pkgPromo);
    if (paymentMethod === 'CASH' && cashReceived !== null && cashReceived < netTotal) {
      throw new BadRequestException('Cash received is less than the order total');
    }
    if (paymentMethod !== 'CASH' && cashReceived !== null) {
      throw new BadRequestException('Cash received is only valid for cash payments');
    }
    const cashChange = paymentMethod === 'CASH' && cashReceived !== null
      ? Math.max(0, cashReceived - netTotal)
      : null;
    const shiftResult = await client.query(
      `SELECT shift_id FROM dailywell.pos_shifts
       WHERE shop_code=$1 AND branch_code=$2 AND status='OPEN' AND is_deleted=FALSE
       ORDER BY opened_at DESC LIMIT 1 FOR UPDATE`,
      [context.shopCode, branchCode],
    );
    const shiftId = shiftResult.rows[0]?.shift_id ?? null;

    const orderCode = await nextRunningCode(client, context.shopCode, 'order');
    const order = await client.query(
      `INSERT INTO dailywell.pos_orders
         (order_code, shop_code, branch_code, shift_id, member_id, customer_name,
          payment_method, transfer_status, transfer_ref_no, subtotal_thb,
          discount_thb, pkg_promo_thb, net_total_thb, order_status,
          order_type, delivery_platform, cash_received_thb, cash_change_thb)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'CONFIRMED',$14,$15,$16,$17)
         RETURNING *`,
      [
        orderCode,
        context.shopCode,
        branchCode,
        shiftId,
        memberId,
        body.customer_name ?? 'ลูกค้าทั่วไป',
        paymentMethod,
        body.transfer_status ?? (paymentMethod === 'PROMPTPAY_TRANSFER' ? 'PENDING_TRANSFER' : 'NOT_APPLICABLE'),
        body.transfer_ref_no ?? null,
        subtotal,
        discount,
        pkgPromo,
        netTotal,
        orderType,
        deliveryPlatform,
        paymentMethod === 'CASH' ? cashReceived : null,
        cashChange,
      ],
    );
    const orderId = Number(order.rows[0].order_id);

    const includedFreeQuantities = new Map<string, number>();
    const additionalFreeLines = promotion.promotions.flatMap((promo) => promo.freeLines)
      .filter((line) => {
        if (!line.includedInCart) return true;
        includedFreeQuantities.set(
          line.menuId,
          (includedFreeQuantities.get(line.menuId) ?? 0) + line.quantity,
        );
        return false;
      });

    for (const item of normalized) {
      const freeQty = Math.min(item.qty, includedFreeQuantities.get(item.menuId) ?? 0);
      includedFreeQuantities.set(item.menuId, Math.max(0, (includedFreeQuantities.get(item.menuId) ?? 0) - freeQty));
      const paidQty = item.qty - freeQty;
      if (paidQty > 0) {
        await client.query(
          `INSERT INTO dailywell.pos_order_items
             (order_id, menu_id, menu_name, serving_unit, unit_price_thb, qty,
              customer_note, line_total_thb, order_type)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [orderId, item.menuId, item.menuName, item.servingUnit, item.price, paidQty,
            item.note, item.price * paidQty, item.orderType],
        );
      }
      if (freeQty > 0) {
        await client.query(
          `INSERT INTO dailywell.pos_order_items
             (order_id, menu_id, menu_name, serving_unit, unit_price_thb, qty,
              customer_note, line_total_thb, order_type)
             VALUES ($1,$2,$3,$4,0,$5,'PROMO_FREE',0,$6)`,
          [orderId, item.menuId, item.menuName, item.servingUnit, freeQty, item.orderType],
        );
      }
      await this.deductBom(
        client,
        context,
        branchCode,
        item.menuId,
        item.qty,
        'SALE_DEDUCT',
        orderCode,
      );
    }

    for (const freeLine of additionalFreeLines) {
      const freeLineOrderType = normalized.find((item) => item.menuId === freeLine.menuId)?.orderType ?? orderType;
      await client.query(
        `INSERT INTO dailywell.pos_order_items
           (order_id, menu_id, menu_name, serving_unit, unit_price_thb, qty,
            customer_note, line_total_thb, order_type)
           SELECT $1, menu_id, menu_name, serving_unit, 0, $2,
                  'PROMO_FREE', 0, $5
           FROM dailywell.menu_items
           WHERE shop_code=$3 AND menu_id=$4 AND is_deleted=FALSE`,
        [orderId, freeLine.quantity, context.shopCode, freeLine.menuId, freeLineOrderType],
      );
      await this.deductBom(
        client,
        context,
        branchCode,
        freeLine.menuId,
        freeLine.quantity,
        'PROMO_FREE_DEDUCT',
        orderCode,
      );
    }

    const pointsEarned = member ? Math.floor(netTotal / 25) : 0;
    if (member) {
      await client.query(
        `UPDATE dailywell.members
         SET points_balance=points_balance-$1+$2,
             total_spend_thb=total_spend_thb+$3, updated_at=NOW()
         WHERE shop_code=$4 AND member_id=$5`,
        [redeemPoints ? 100 : 0, pointsEarned, netTotal, context.shopCode, memberId],
      );
      if (redeemPoints) {
        await client.query(
          `INSERT INTO dailywell.point_ledger
           (shop_code, branch_code, member_id, entry_type, points_delta,
            promo_cost_thb, reference_code, note)
           VALUES ($1,$2,$3,'REDEEM',-100,20,$4,'POS redemption')`,
          [context.shopCode, branchCode, memberId, orderCode],
        );
      }
      if (pointsEarned > 0) {
        await client.query(
          `INSERT INTO dailywell.point_ledger
           (shop_code, branch_code, member_id, entry_type, points_delta,
            promo_cost_thb, reference_code, note)
           VALUES ($1,$2,$3,'EARN',$4,0,$5,'POS order points')`,
          [context.shopCode, branchCode, memberId, pointsEarned, orderCode],
        );
      }
    }

    return {
      order_id: orderId,
      order_code: orderCode,
      branch_code: branchCode,
      subtotal,
      discount,
      member_discount_thb: memberDiscount,
      points_discount_thb: pointsDiscount,
      manual_discount_thb: manualDiscount,
      pkg_promo_thb: pkgPromo,
      net_total_thb: netTotal,
      points_earned: pointsEarned,
      points_balance: member
        ? Number(member.points_balance) - (redeemPoints ? 100 : 0) + pointsEarned
        : undefined,
      promotions: promotion.promotions,
    };
  }

  async verifySlip(context: AuthContext, body: Record<string, unknown>) {
    const orderId = Number(body.orderId ?? body.order_id);
    const qrData = String(body.qrData ?? body.qr_data ?? '').trim();
    if (!Number.isInteger(orderId) || orderId <= 0) throw new BadRequestException('orderId is required');
    if (!qrData) throw new BadRequestException('qrData is required');
    if (body.shopId && String(body.shopId) !== context.shopCode) throw new ForbiddenException('Shop outside assigned scope');

    await this.database.query(
      `CREATE TABLE IF NOT EXISTS dailywell.system_slip_verification (
         config_id SMALLINT PRIMARY KEY DEFAULT 1,
         enabled BOOLEAN NOT NULL DEFAULT FALSE,
         verify_url TEXT,
         api_key_encrypted TEXT,
         updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
       )`,
    );
    await this.database.query(
      `CREATE TABLE IF NOT EXISTS dailywell.payment_transactions (
         transaction_id BIGSERIAL PRIMARY KEY,
         trans_ref VARCHAR(128) NOT NULL UNIQUE,
         order_id BIGINT NOT NULL,
         shop_code VARCHAR(40) NOT NULL,
         branch_code VARCHAR(32) NOT NULL,
         paid_amount NUMERIC(12,2) NOT NULL,
         recipient_last4 VARCHAR(4),
         recipient_name VARCHAR(180),
         qr_data_hash VARCHAR(64),
         provider_response JSONB,
         status VARCHAR(20) NOT NULL DEFAULT 'VERIFIED',
         created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
       )`,
    );

    return this.database.transaction(async (client) => {
      const orderResult = await client.query(
        `SELECT order_id, shop_code, branch_code, net_total_thb, order_status
         FROM dailywell.pos_orders
         WHERE order_id=$1 AND shop_code=$2 AND is_deleted=FALSE`,
        [orderId, context.shopCode],
      );
      if (!orderResult.rows.length) throw new BadRequestException('Order not found');
      const order = orderResult.rows[0];
      if (order.order_status === 'PAID') throw new ConflictException('Bill has already been paid');

      const accountResult = await client.query(
        `SELECT account_last4, bank_account_no, bank_account_name
         FROM dailywell.branch_payment_accounts
         WHERE shop_code=$1 AND branch_code=$2 AND is_deleted=FALSE AND status='ACTIVE'
         ORDER BY is_primary_account DESC, account_id LIMIT 1`,
        [context.shopCode, order.branch_code],
      );
      if (!accountResult.rows.length) throw new BadRequestException('Payment settings are not configured');
      const account = accountResult.rows[0];
      const systemResult = await client.query(
        `SELECT enabled, verify_url, api_key_encrypted
         FROM dailywell.system_slip_verification WHERE config_id=1`,
      );
      const system = systemResult.rows[0];
      const verifyUrl = String(system?.verify_url ?? '').trim();
      if (!system?.enabled || !verifyUrl || !system.api_key_encrypted) {
        throw new BadRequestException('ระบบตรวจสอบสลิปถูกปิดใช้งาน');
      }

      let apiKey = '';
      if (system.api_key_encrypted) {
        try { apiKey = decryptSecret(String(system.api_key_encrypted)); }
        catch { throw new BadRequestException('Slip API Key cannot be decrypted'); }
      }
      let providerResponse: Response;
      try {
        providerResponse = await fetch(verifyUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(apiKey ? { Authorization: `Bearer ${apiKey}`, 'x-api-key': apiKey } : {}),
          },
          body: JSON.stringify({ qrData, qr_data: qrData, orderId, shopId: context.shopCode }),
        });
      } catch {
        throw new BadRequestException('Slip verification service is unavailable');
      }
      const result = await providerResponse.json().catch(() => null) as Record<string, unknown> | null;
      if (!providerResponse.ok || !result) throw new BadRequestException('Slip is invalid');
      const success = result.success === true || result.status === 'SUCCESS' || result.status === 'success';
      if (!success) throw new BadRequestException('Slip is invalid');

      const transRef = String(result.trans_ref ?? result.transRef ?? result.transaction_ref ?? '').trim();
      if (!transRef) throw new BadRequestException('Slip reference is missing');
      const paidAmount = Number(result.paid_amount ?? result.amount ?? result.paidAmount);
      if (!Number.isFinite(paidAmount) || paidAmount < 0) throw new BadRequestException('Slip amount is invalid');
      const netTotal = Number(order.net_total_thb);
      if (paidAmount < netTotal) throw new BadRequestException('ยอดเงินโอนไม่ครบตามบิล');

      const recipient = (result.receiver ?? result.account ?? result.recipient ?? {}) as Record<string, unknown>;
      const recipientLast4 = String(result.account_last4 ?? recipient.account_last4 ?? recipient.last4 ?? '').replace(/[^0-9]/g, '');
      const recipientName = String(result.account_name ?? recipient.account_name ?? recipient.name ?? account.bank_account_name ?? '').trim();
      const accountNumberDigits = String(account.bank_account_no ?? '').replace(/[^0-9]/g, '');
      const derivedLast4 = accountNumberDigits.length >= 4 ? accountNumberDigits.slice(-4) : '';
      const accountLast4 = String(account.account_last4 ?? '').replace(/[^0-9]/g, '') || derivedLast4;
      const accountName = String(account.bank_account_name ?? '').trim();
      const last4Matches = !accountLast4 || recipientLast4 === accountLast4;
      const nameMatches = !accountName || recipientName.toLocaleLowerCase('th-TH') === accountName.toLocaleLowerCase('th-TH');
      if (!last4Matches && !nameMatches) throw new BadRequestException('บัญชีผู้รับไม่ตรงกับร้าน');

      const duplicate = await client.query(
        'SELECT transaction_id FROM dailywell.payment_transactions WHERE trans_ref=$1',
        [transRef],
      );
      if (duplicate.rows.length) throw new ConflictException('สลิปนี้ถูกใช้งานแล้ว');

      await client.query(
        `INSERT INTO dailywell.payment_transactions
         (trans_ref, order_id, shop_code, branch_code, paid_amount, recipient_last4,
          recipient_name, qr_data_hash, provider_response, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,'VERIFIED')`,
        [
          transRef, orderId, context.shopCode, order.branch_code, paidAmount,
          recipientLast4 || null, recipientName || null,
          createHash('sha256').update(qrData).digest('hex'),
          JSON.stringify(result),
        ],
      );

      await client.query(
        `ALTER TABLE dailywell.pos_orders DROP CONSTRAINT IF EXISTS pos_orders_order_status_check`,
      );
      await client.query(
        `ALTER TABLE dailywell.pos_orders ADD CONSTRAINT pos_orders_order_status_check
         CHECK (order_status IN ('CONFIRMED','PAID','VOIDED'))`,
      );
      await client.query(
        `UPDATE dailywell.pos_orders
         SET transfer_status='TRANSFER_RECEIVED',
             transfer_ref_no=$1,
             transfer_received_at=NOW(),
             order_status='PAID',
             updated_at=NOW()
         WHERE order_id=$2 AND shop_code=$3`,
        [transRef, orderId, context.shopCode],
      );
      return { success: true, trans_ref: transRef, paid_amount: paidAmount, order_id: orderId };
    });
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

    const result = await this.database.query(
      `INSERT INTO dailywell.pos_shifts
       (shop_code, branch_code, opened_by_user, opening_cash_thb, status)
       VALUES ($1,$2,$3,$4,'OPEN') RETURNING *`,
      [context.shopCode, branchCode, context.userCode, openingCash],
    );
    return result.rows[0];
  }

  async currentShift(context: AuthContext) {
    if (!context.branchCode || context.branchCode === 'ALL') {
      throw new BadRequestException('POS session must be bound to a branch');
    }
    const result = await this.database.query(
      `SELECT s.shift_id, s.branch_code, s.status, s.opened_at, s.opened_by_user,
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
         COALESCE(sum(CASE WHEN payment_method='DELIVERY_PLATFORM' THEN net_total_thb ELSE 0 END),0) AS platform_sales_thb,
         COALESCE(sum(CASE WHEN payment_method='PACKAGE_PASS' THEN net_total_thb ELSE 0 END),0) AS package_redeem_thb
       FROM dailywell.pos_orders
       WHERE shop_code=$1 AND branch_code=$2 AND shift_id=$3
         AND order_status='CONFIRMED' AND is_deleted=FALSE`,
      [context.shopCode, branchCode, shiftId],
    );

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
         (shift_id, shop_code, branch_code, total_orders_count,
          gross_sales_thb, discount_total_thb, net_sales_thb, cash_sales_thb,
          transfer_sales_thb, package_redeem_thb, platform_sales_thb)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         RETURNING *`,
        [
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
          Number(sums.platform_sales_thb),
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

    const accountId = body.account_id === undefined || body.account_id === null || body.account_id === ''
      ? null
      : String(body.account_id);
    if (accountId !== null) {
      if (!/^[1-9][0-9]*$/.test(accountId)) throw new BadRequestException('Invalid account_id');
      const account = await this.database.query(
        `SELECT account_id FROM dailywell.branch_payment_accounts
         WHERE account_id=$1 AND shop_code=$2 AND branch_code=$3 AND is_deleted=FALSE`,
        [accountId, context.shopCode, branchCode],
      );
      if (!account.rows.length) throw new BadRequestException('Payment account not found');
    }

    const result = await this.database.query(
      `INSERT INTO dailywell.transfer_alert_logs
       (shop_code, branch_code, order_code, account_id, account_summary,
        transfer_ref_no, amount_thb, transfer_received_at, sound_played, created_by_user)
       VALUES ($1,$2,$3,$4,$5,$6,$7,NOW(),$8,$9) RETURNING *`,
      [
        context.shopCode,
        branchCode,
        orderCode,
        accountId,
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
              o.order_type, o.delivery_platform,
              COALESCE(json_agg(json_build_object('menu_name', i.menu_name, 'serving_unit', i.serving_unit,
                'qty', i.qty, 'customer_note', i.customer_note, 'order_type', i.order_type) ORDER BY i.order_item_id)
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

  private async resolveMemberId(
    client: pg.PoolClient,
    shopCode: string,
    value: unknown,
  ): Promise<string | null> {
    if (value === undefined || value === null || value === '') return null;
    const memberId = String(value);
    if (!/^[1-9][0-9]*$/.test(memberId)) throw new BadRequestException('Invalid member_id');
    const result = await client.query(
      `SELECT member_id FROM dailywell.members
       WHERE shop_code=$1 AND member_id=$2 AND is_deleted=FALSE`,
      [shopCode, memberId],
    );
    if (!result.rows.length) throw new BadRequestException('Member not found');
    return memberId;
  }

  private async getMemberForOrder(
    client: pg.PoolClient,
    shopCode: string,
    memberId: string,
    lock: boolean,
  ) {
    const result = await client.query(
      `SELECT member_id, tier_code, points_balance
       FROM dailywell.members
       WHERE shop_code=$1 AND member_id=$2 AND is_deleted=FALSE
       ${lock ? 'FOR UPDATE' : ''}`,
      [shopCode, memberId],
    );
    if (!result.rows.length) throw new BadRequestException('Member not found');
    return result.rows[0] as { member_id: string; tier_code: string; points_balance: number | string };
  }

  private parsePaymentMethod(value: unknown) {
    const method = String(value ?? 'PROMPTPAY_TRANSFER');
    if (!['PROMPTPAY_TRANSFER', 'CASH', 'PACKAGE_PASS', 'DELIVERY_PLATFORM'].includes(method)) {
      throw new BadRequestException('Invalid payment_method');
    }
    return method;
  }

  private parseOrderType(value: unknown) {
    const type = String(value ?? 'DINE_IN');
    if (!['DINE_IN', 'TAKEAWAY', 'DELIVERY'].includes(type)) {
      throw new BadRequestException('Invalid order_type');
    }
    return type;
  }

  private parseDeliveryPlatform(value: unknown) {
    const platform = String(value ?? 'ร้านจัดส่งเอง');
    if (!['ร้านจัดส่งเอง', 'LINE MAN', 'GrabFood', 'Robinhood', 'ShopeeFood'].includes(platform)) {
      throw new BadRequestException('Invalid delivery_platform');
    }
    return platform;
  }

  private parseCashReceived(value: unknown): number | null {
    if (value === undefined || value === null || value === '') return null;
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount < 0) {
      throw new BadRequestException('Invalid cash_received_thb');
    }
    return amount;
  }

  private parseManualDiscount(value: unknown, subtotal: number): number {
    if (value === undefined || value === null || value === '') return 0;
    if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !value.trim())) {
      throw new BadRequestException('Invalid manual_discount_thb');
    }
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount < 0) {
      throw new BadRequestException('Invalid manual_discount_thb');
    }
    const rounded = Math.round((amount + Number.EPSILON) * 100) / 100;
    if (rounded > subtotal) throw new BadRequestException('Manual discount exceeds subtotal');
    return rounded;
  }

  private getMemberDiscount(subtotal: number, tierCode: string) {
    return tierCode.toUpperCase() === 'GOLD' ? Math.round(subtotal * 0.05) : 0;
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
    menuId: string,
    quantity: number,
    movementType: 'SALE_DEDUCT' | 'PROMO_FREE_DEDUCT',
    referenceCode: string,
  ) {
    const bom = await client.query(
      `SELECT b.ingredient_id, b.qty_per_unit, b.waste_percent,
              i.pack_to_recipe_qty, i.yield_percent
       FROM dailywell.recipe_bom b
       JOIN dailywell.ingredients_catalog i ON i.ingredient_id=b.ingredient_id
       JOIN dailywell.menu_items m
         ON m.shop_code=b.shop_code AND m.menu_id=b.menu_id
        AND m.stock_deduction_enabled=TRUE
       WHERE b.shop_code=$1 AND b.menu_id=$2 AND b.is_deleted=FALSE
         AND i.auto_deduct_on_sale=TRUE`,
      [context.shopCode, menuId],
    );

    for (const row of bom.rows as Array<Record<string, unknown>>) {
      const yieldPercent = Number(row.yield_percent);
      const wastePercent = Number(row.waste_percent);
      const qty =
        (Number(row.qty_per_unit) * quantity * (1 + wastePercent / 100)) /
        (yieldPercent / 100);

      const inventory = await client.query(
        `SELECT on_hand_recipe_qty FROM dailywell.branch_inventory
         WHERE shop_code=$1 AND branch_code=$2 AND ingredient_id=$3
         FOR UPDATE`,
        [context.shopCode, branchCode, String(row.ingredient_id)],
      );
      const onHand = Number(inventory.rows[0]?.on_hand_recipe_qty ?? 0);
      if (onHand < qty)
        throw new BadRequestException(`Insufficient stock: ${row.ingredient_id}`);

      await client.query(
        `UPDATE dailywell.branch_inventory
         SET on_hand_recipe_qty=on_hand_recipe_qty-$1, updated_at=NOW()
         WHERE shop_code=$2 AND branch_code=$3 AND ingredient_id=$4`,
        [qty, context.shopCode, branchCode, String(row.ingredient_id)],
      );
      await client.query(
        `INSERT INTO dailywell.stock_movements
         (shop_code, branch_code, ingredient_id, movement_type, qty_delta,
          reference_code, note, actor_user_code)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          context.shopCode,
          branchCode,
          String(row.ingredient_id),
          movementType,
          -qty,
          referenceCode,
          `BOM deduction for ${menuId}`,
          context.userCode,
        ],
      );
    }
  }
}

function PromoEvaluatorNet(subtotal: number, discount: number) {
  return Math.max(0, Math.round((subtotal - discount + Number.EPSILON) * 100) / 100);
}
