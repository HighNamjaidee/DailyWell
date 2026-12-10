ALTER TABLE dailywell.menu_items
  ADD COLUMN IF NOT EXISTS stock_deduction_enabled BOOLEAN NOT NULL DEFAULT FALSE;
