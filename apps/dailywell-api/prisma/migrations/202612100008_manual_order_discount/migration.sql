ALTER TABLE dailywell.customer_order_reviews
  ADD COLUMN IF NOT EXISTS manual_discount_thb NUMERIC(12, 2) NOT NULL DEFAULT 0
    CHECK (manual_discount_thb >= 0);
