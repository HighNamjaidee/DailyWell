ALTER TABLE dailywell.product_promo_packages
  ADD COLUMN IF NOT EXISTS pricing_mode VARCHAR(24) NOT NULL DEFAULT 'LEGACY',
  ADD COLUMN IF NOT EXISTS fixed_bundle_price NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS show_on_customer_display BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE dailywell.product_promo_packages
  ADD CONSTRAINT product_promo_pricing_mode_check
    CHECK (pricing_mode IN ('LEGACY', 'FIXED_BUNDLE', 'SELECTIVE_SLOTS'));

ALTER TABLE dailywell.product_promo_package_items
  ALTER COLUMN menu_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS slot_index INTEGER,
  ADD COLUMN IF NOT EXISTS scope_type VARCHAR(16) NOT NULL DEFAULT 'PRODUCT',
  ADD COLUMN IF NOT EXISTS category_name VARCHAR(120),
  ADD COLUMN IF NOT EXISTS is_charged BOOLEAN NOT NULL DEFAULT TRUE;

WITH ranked_slots AS (
  SELECT promo_item_id,
         ROW_NUMBER() OVER (PARTITION BY promo_code ORDER BY promo_item_id) - 1 AS slot_index
  FROM dailywell.product_promo_package_items
)
UPDATE dailywell.product_promo_package_items AS item
SET slot_index = ranked_slots.slot_index,
    is_charged = item.role_in_promo <> 'FREE_REWARD'
FROM ranked_slots
WHERE item.promo_item_id = ranked_slots.promo_item_id
  AND item.slot_index IS NULL;

ALTER TABLE dailywell.product_promo_package_items
  ALTER COLUMN slot_index SET NOT NULL,
  ADD CONSTRAINT product_promo_item_scope_check
    CHECK (scope_type IN ('PRODUCT', 'CATEGORY')),
  ADD CONSTRAINT product_promo_item_target_check
    CHECK (
      (scope_type = 'PRODUCT' AND menu_id IS NOT NULL AND category_name IS NULL)
      OR (scope_type = 'CATEGORY' AND menu_id IS NULL AND category_name IS NOT NULL)
    );

CREATE INDEX IF NOT EXISTS idx_promo_items_slot_order
  ON dailywell.product_promo_package_items (promo_code, slot_index);

CREATE TABLE dailywell.customer_display_settings (
  shop_code VARCHAR(40) NOT NULL REFERENCES dailywell.tenants(shop_code),
  branch_scope VARCHAR(32) NOT NULL,
  slide_duration_seconds NUMERIC(3, 1) NOT NULL DEFAULT 4.5
    CHECK (slide_duration_seconds IN (3.5, 4.5, 6.0)),
  recommended_menu_ids JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(recommended_menu_ids) = 'array'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (shop_code, branch_scope)
);

CREATE TABLE dailywell.customer_display_slides (
  slide_id BIGSERIAL PRIMARY KEY,
  shop_code VARCHAR(40) NOT NULL REFERENCES dailywell.tenants(shop_code),
  branch_scope VARCHAR(32) NOT NULL,
  slide_code VARCHAR(32) NOT NULL,
  slide_order INTEGER NOT NULL CHECK (slide_order >= 0),
  badge VARCHAR(120) NOT NULL DEFAULT '',
  price_tag VARCHAR(120) NOT NULL DEFAULT '',
  title VARCHAR(180) NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (shop_code, branch_scope, slide_code),
  UNIQUE (shop_code, branch_scope, slide_order)
);
