ALTER TABLE dailywell.menu_items ADD COLUMN IF NOT EXISTS category_id BIGINT;

CREATE TABLE IF NOT EXISTS dailywell.menu_categories (
  category_id BIGSERIAL PRIMARY KEY,
  category_code VARCHAR(60) NOT NULL,
  shop_code VARCHAR(40) NOT NULL REFERENCES dailywell.tenants(shop_code),
  category_name VARCHAR(120) NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (shop_code, category_code)
);

CREATE TABLE IF NOT EXISTS dailywell.menu_tags (
  tag_id BIGSERIAL PRIMARY KEY,
  tag_code VARCHAR(60) NOT NULL,
  shop_code VARCHAR(40) NOT NULL REFERENCES dailywell.tenants(shop_code),
  tag_name VARCHAR(120) NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (shop_code, tag_code)
);

CREATE TABLE IF NOT EXISTS dailywell.menu_item_tags (
  menu_id BIGINT NOT NULL REFERENCES dailywell.menu_items(menu_id) ON DELETE CASCADE,
  tag_id BIGINT NOT NULL REFERENCES dailywell.menu_tags(tag_id) ON DELETE CASCADE,
  shop_code VARCHAR(40) NOT NULL REFERENCES dailywell.tenants(shop_code),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (menu_id, tag_id)
);
