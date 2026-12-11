ALTER TABLE dailywell.ingredients_catalog
  ADD COLUMN category VARCHAR(100) NOT NULL DEFAULT 'ผักและผลไม้สด',
  ADD COLUMN supplier VARCHAR(150) NOT NULL DEFAULT 'แม็คโคร (Makro)',
  ADD COLUMN seasons TEXT[] NOT NULL DEFAULT ARRAY['YEAR_ROUND']::TEXT[],
  ADD COLUMN auto_deduct_on_sale BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE dailywell.branch_inventory
  ADD COLUMN storage_location VARCHAR(120) NOT NULL DEFAULT '';
