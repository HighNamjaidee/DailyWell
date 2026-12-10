ALTER TABLE dailywell.branch_payment_accounts
  ADD COLUMN IF NOT EXISTS account_last4 VARCHAR(4);

UPDATE dailywell.branch_payment_accounts
SET account_last4 = RIGHT(REGEXP_REPLACE(COALESCE(bank_account_no, ''), '[^0-9]', '', 'g'), 4)
WHERE COALESCE(bank_account_no, '') <> ''
  AND LENGTH(REGEXP_REPLACE(bank_account_no, '[^0-9]', '', 'g')) >= 4
  AND (account_last4 IS NULL OR account_last4 = '');

CREATE TABLE IF NOT EXISTS dailywell.payment_transactions (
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
);

CREATE TABLE IF NOT EXISTS dailywell.system_slip_verification (
  config_id SMALLINT PRIMARY KEY DEFAULT 1,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  verify_url TEXT,
  api_key_encrypted TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE dailywell.pos_orders DROP CONSTRAINT IF EXISTS pos_orders_order_status_check;
ALTER TABLE dailywell.pos_orders
  ADD CONSTRAINT pos_orders_order_status_check
  CHECK (order_status IN ('CONFIRMED','PAID','VOIDED'));
