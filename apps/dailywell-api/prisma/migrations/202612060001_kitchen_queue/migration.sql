ALTER TABLE dailywell.pos_orders
  ADD COLUMN prep_status VARCHAR(16) NOT NULL DEFAULT 'COMPLETED'
  CHECK (prep_status IN ('PENDING', 'PREPARING', 'READY', 'COMPLETED'));

ALTER TABLE dailywell.pos_orders ALTER COLUMN prep_status SET DEFAULT 'PENDING';

CREATE INDEX idx_pos_orders_kitchen_queue
  ON dailywell.pos_orders (shop_code, branch_code, confirmed_at)
  WHERE is_deleted=FALSE AND order_status='CONFIRMED' AND prep_status <> 'COMPLETED';