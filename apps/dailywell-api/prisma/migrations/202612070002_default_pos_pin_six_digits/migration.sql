UPDATE dailywell.users
SET pin_hash = '$2b$12$6rGhNEZ1oAYDLcBCL9/xRu9.OEYDHBVuPFHCKmbfiUR5YEnt90eOC',
    updated_at = NOW()
WHERE pin_hash = '$2b$12$6CNvbhCidtZc4H85LvR0y.lJhd13hkA1EZ2rxjZvqzWYplskJQhuy'
  AND is_active = TRUE
  AND is_deleted = FALSE;
