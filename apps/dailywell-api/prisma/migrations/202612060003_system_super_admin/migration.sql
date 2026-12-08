ALTER TABLE dailywell.users
  ALTER COLUMN shop_code DROP NOT NULL;

UPDATE dailywell.users
SET shop_code = NULL,
    branch_scope = 'ALL',
    updated_at = NOW()
WHERE role_code = 'SUPER_ADMIN' AND is_deleted = FALSE;
