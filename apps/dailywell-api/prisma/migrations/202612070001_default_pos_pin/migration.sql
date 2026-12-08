UPDATE dailywell.users
SET pin_hash = '$2b$12$6CNvbhCidtZc4H85LvR0y.lJhd13hkA1EZ2rxjZvqzWYplskJQhuy',
    updated_at = NOW()
WHERE pin_hash IS NULL
  AND is_active = TRUE
  AND is_deleted = FALSE;
