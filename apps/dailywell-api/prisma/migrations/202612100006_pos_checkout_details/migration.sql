ALTER TABLE dailywell.customer_order_reviews
  ADD COLUMN redeem_points BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN order_type VARCHAR(16) NOT NULL DEFAULT 'DINE_IN'
    CHECK (order_type IN ('DINE_IN', 'TAKEAWAY', 'DELIVERY')),
  ADD COLUMN delivery_platform VARCHAR(40) NOT NULL DEFAULT 'ร้านจัดส่งเอง',
  ADD COLUMN cash_received_thb NUMERIC(12, 2)
    CHECK (cash_received_thb IS NULL OR cash_received_thb >= 0),
  ADD COLUMN cash_change_thb NUMERIC(12, 2)
    CHECK (cash_change_thb IS NULL OR cash_change_thb >= 0);

ALTER TABLE dailywell.customer_order_reviews
  DROP CONSTRAINT IF EXISTS customer_order_reviews_payment_method_check,
  ADD CONSTRAINT customer_order_reviews_payment_method_check
    CHECK (payment_method IN ('PROMPTPAY_TRANSFER', 'CASH', 'PACKAGE_PASS', 'DELIVERY_PLATFORM'));

ALTER TABLE dailywell.customer_order_review_items
  ADD COLUMN order_type VARCHAR(16) NOT NULL DEFAULT 'DINE_IN'
    CHECK (order_type IN ('DINE_IN', 'TAKEAWAY', 'DELIVERY'));

ALTER TABLE dailywell.pos_orders
  ADD COLUMN order_type VARCHAR(16) NOT NULL DEFAULT 'DINE_IN'
    CHECK (order_type IN ('DINE_IN', 'TAKEAWAY', 'DELIVERY')),
  ADD COLUMN delivery_platform VARCHAR(40) NOT NULL DEFAULT 'ร้านจัดส่งเอง',
  ADD COLUMN cash_received_thb NUMERIC(12, 2)
    CHECK (cash_received_thb IS NULL OR cash_received_thb >= 0),
  ADD COLUMN cash_change_thb NUMERIC(12, 2)
    CHECK (cash_change_thb IS NULL OR cash_change_thb >= 0);

ALTER TABLE dailywell.pos_orders
  DROP CONSTRAINT IF EXISTS pos_orders_payment_method_check,
  ADD CONSTRAINT pos_orders_payment_method_check
    CHECK (payment_method IN ('PROMPTPAY_TRANSFER', 'CASH', 'PACKAGE_PASS', 'DELIVERY_PLATFORM'));

ALTER TABLE dailywell.pos_order_items
  ADD COLUMN order_type VARCHAR(16) NOT NULL DEFAULT 'DINE_IN'
    CHECK (order_type IN ('DINE_IN', 'TAKEAWAY', 'DELIVERY'));

ALTER TABLE dailywell.shift_z_reports
  ADD COLUMN platform_sales_thb NUMERIC(12, 2) NOT NULL DEFAULT 0
    CHECK (platform_sales_thb >= 0);
