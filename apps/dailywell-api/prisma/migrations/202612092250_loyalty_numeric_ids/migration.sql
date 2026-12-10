-- Replace loyalty business codes with existing numeric primary keys.
BEGIN;

ALTER TABLE dailywell.point_ledger ADD COLUMN member_id BIGINT;
UPDATE dailywell.point_ledger p
SET member_id = m.member_id
FROM dailywell.members m
WHERE p.shop_code = m.shop_code AND p.member_code = m.member_code;
ALTER TABLE dailywell.point_ledger
  ALTER COLUMN member_id SET NOT NULL,
  DROP CONSTRAINT point_ledger_member_code_fkey,
  DROP COLUMN member_code,
  ADD CONSTRAINT point_ledger_member_id_fkey
    FOREIGN KEY (member_id) REFERENCES dailywell.members(member_id);

ALTER TABLE dailywell.member_packages
  ADD COLUMN member_id BIGINT,
  ADD COLUMN package_id BIGINT;
UPDATE dailywell.member_packages mp
SET member_id = m.member_id
FROM dailywell.members m
WHERE mp.shop_code = m.shop_code AND mp.member_code = m.member_code;
UPDATE dailywell.member_packages mp
SET package_id = p.package_id
FROM dailywell.packages_master p
WHERE mp.shop_code = p.shop_code AND mp.package_code = p.package_code;
ALTER TABLE dailywell.member_packages
  ALTER COLUMN member_id SET NOT NULL,
  ALTER COLUMN package_id SET NOT NULL,
  DROP CONSTRAINT member_packages_member_code_fkey,
  DROP CONSTRAINT member_packages_package_code_fkey,
  DROP COLUMN member_code,
  DROP COLUMN package_code,
  ADD CONSTRAINT member_packages_member_id_fkey
    FOREIGN KEY (member_id) REFERENCES dailywell.members(member_id),
  ADD CONSTRAINT member_packages_package_id_fkey
    FOREIGN KEY (package_id) REFERENCES dailywell.packages_master(package_id);

ALTER TABLE dailywell.customer_order_reviews ADD COLUMN member_id BIGINT;
UPDATE dailywell.customer_order_reviews r
SET member_id = m.member_id
FROM dailywell.members m
WHERE r.shop_code = m.shop_code AND r.member_code = m.member_code;
ALTER TABLE dailywell.customer_order_reviews
  DROP CONSTRAINT customer_order_reviews_review_code_key,
  DROP COLUMN review_code,
  DROP COLUMN member_code,
  ADD CONSTRAINT customer_order_reviews_member_id_fkey
    FOREIGN KEY (member_id) REFERENCES dailywell.members(member_id);

ALTER TABLE dailywell.pos_orders ADD COLUMN member_id BIGINT;
UPDATE dailywell.pos_orders o
SET member_id = m.member_id
FROM dailywell.members m
WHERE o.shop_code = m.shop_code AND o.member_code = m.member_code;
ALTER TABLE dailywell.pos_orders
  DROP COLUMN member_code,
  ADD CONSTRAINT pos_orders_member_id_fkey
    FOREIGN KEY (member_id) REFERENCES dailywell.members(member_id);

ALTER TABLE dailywell.members
  DROP CONSTRAINT members_member_code_key,
  DROP COLUMN member_code;
ALTER TABLE dailywell.packages_master
  DROP CONSTRAINT packages_master_package_code_key,
  DROP COLUMN package_code;

ALTER TABLE dailywell.pos_shifts
  DROP CONSTRAINT pos_shifts_shift_code_key,
  DROP COLUMN shift_code;
ALTER TABLE dailywell.shift_z_reports
  DROP CONSTRAINT shift_z_reports_z_report_code_key,
  DROP COLUMN z_report_code;

COMMIT;
