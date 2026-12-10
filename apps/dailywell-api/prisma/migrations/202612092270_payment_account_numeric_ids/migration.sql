BEGIN;

ALTER TABLE dailywell.transfer_alert_logs
  ADD COLUMN account_id BIGINT;

UPDATE dailywell.transfer_alert_logs alerts
SET account_id = accounts.account_id
FROM dailywell.branch_payment_accounts accounts
WHERE alerts.account_rule_id = accounts.account_rule_id
  AND alerts.shop_code = accounts.shop_code
  AND alerts.branch_code = accounts.branch_code;

ALTER TABLE dailywell.transfer_alert_logs
  DROP COLUMN account_rule_id,
  ADD CONSTRAINT transfer_alert_logs_account_id_fkey
    FOREIGN KEY (account_id) REFERENCES dailywell.branch_payment_accounts(account_id);

ALTER TABLE dailywell.branch_payment_accounts
  DROP CONSTRAINT branch_payment_accounts_account_rule_id_key,
  DROP COLUMN account_rule_id;

COMMIT;
