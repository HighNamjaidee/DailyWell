BEGIN;

ALTER TABLE dailywell.recipe_bom
  ADD COLUMN menu_id BIGINT,
  ADD COLUMN ingredient_id BIGINT;

UPDATE dailywell.recipe_bom b
SET menu_id = m.menu_id
FROM dailywell.menu_items m
WHERE b.shop_code = m.shop_code AND b.menu_code = m.menu_code;

UPDATE dailywell.recipe_bom b
SET ingredient_id = i.ingredient_id
FROM dailywell.ingredients_catalog i
WHERE b.shop_code = i.shop_code AND b.item_code = i.item_code;

ALTER TABLE dailywell.recipe_bom
  ALTER COLUMN menu_id SET NOT NULL,
  ALTER COLUMN ingredient_id SET NOT NULL,
  DROP CONSTRAINT IF EXISTS recipe_bom_menu_code_fkey,
  DROP CONSTRAINT IF EXISTS recipe_bom_item_code_fkey,
  DROP COLUMN menu_code,
  DROP COLUMN item_code,
  ADD CONSTRAINT recipe_bom_menu_id_fkey FOREIGN KEY (menu_id) REFERENCES dailywell.menu_items(menu_id),
  ADD CONSTRAINT recipe_bom_ingredient_id_fkey FOREIGN KEY (ingredient_id) REFERENCES dailywell.ingredients_catalog(ingredient_id);

ALTER TABLE dailywell.product_promo_package_items
  ADD COLUMN menu_id BIGINT;

UPDATE dailywell.product_promo_package_items p
SET menu_id = m.menu_id
FROM dailywell.menu_items m
WHERE p.menu_code = m.menu_code;

ALTER TABLE dailywell.product_promo_package_items
  ALTER COLUMN menu_id SET NOT NULL,
  DROP CONSTRAINT IF EXISTS product_promo_package_items_menu_code_fkey,
  DROP COLUMN menu_code,
  ADD CONSTRAINT product_promo_package_items_menu_id_fkey FOREIGN KEY (menu_id) REFERENCES dailywell.menu_items(menu_id);

ALTER TABLE dailywell.branch_inventory
  ADD COLUMN ingredient_id BIGINT;

UPDATE dailywell.branch_inventory bi
SET ingredient_id = i.ingredient_id
FROM dailywell.ingredients_catalog i
WHERE bi.shop_code = i.shop_code AND bi.item_code = i.item_code;

ALTER TABLE dailywell.branch_inventory
  DROP CONSTRAINT IF EXISTS branch_inventory_branch_code_item_code_key,
  DROP CONSTRAINT IF EXISTS branch_inventory_item_code_fkey,
  ALTER COLUMN ingredient_id SET NOT NULL,
  DROP COLUMN item_code,
  ADD CONSTRAINT branch_inventory_ingredient_id_fkey FOREIGN KEY (ingredient_id) REFERENCES dailywell.ingredients_catalog(ingredient_id),
  ADD CONSTRAINT branch_inventory_branch_ingredient_key UNIQUE (branch_code, ingredient_id);

ALTER TABLE dailywell.stock_movements
  ADD COLUMN ingredient_id BIGINT;

UPDATE dailywell.stock_movements sm
SET ingredient_id = i.ingredient_id
FROM dailywell.ingredients_catalog i
WHERE sm.shop_code = i.shop_code AND sm.item_code = i.item_code;

ALTER TABLE dailywell.stock_movements
  ALTER COLUMN ingredient_id SET NOT NULL,
  DROP CONSTRAINT IF EXISTS stock_movements_item_code_fkey,
  DROP COLUMN item_code,
  ADD CONSTRAINT stock_movements_ingredient_id_fkey FOREIGN KEY (ingredient_id) REFERENCES dailywell.ingredients_catalog(ingredient_id);

ALTER TABLE dailywell.customer_order_review_items
  ADD COLUMN menu_id BIGINT;

UPDATE dailywell.customer_order_review_items ri
SET menu_id = m.menu_id
FROM dailywell.menu_items m
JOIN dailywell.customer_order_reviews r ON r.shop_code = m.shop_code
WHERE ri.review_id = r.review_id AND ri.menu_code = m.menu_code;

ALTER TABLE dailywell.customer_order_review_items
  ALTER COLUMN menu_id SET NOT NULL,
  DROP CONSTRAINT IF EXISTS customer_order_review_items_menu_code_fkey,
  DROP COLUMN menu_code,
  ADD CONSTRAINT customer_order_review_items_menu_id_fkey FOREIGN KEY (menu_id) REFERENCES dailywell.menu_items(menu_id);

ALTER TABLE dailywell.pos_order_items
  ADD COLUMN menu_id BIGINT;

UPDATE dailywell.pos_order_items oi
SET menu_id = m.menu_id
FROM dailywell.menu_items m
JOIN dailywell.pos_orders o ON o.shop_code = m.shop_code
WHERE oi.order_id = o.order_id AND oi.menu_code = m.menu_code;

ALTER TABLE dailywell.pos_order_items
  ALTER COLUMN menu_id SET NOT NULL,
  DROP CONSTRAINT IF EXISTS pos_order_items_menu_code_fkey,
  DROP COLUMN menu_code,
  ADD CONSTRAINT pos_order_items_menu_id_fkey FOREIGN KEY (menu_id) REFERENCES dailywell.menu_items(menu_id);

DROP INDEX IF EXISTS dailywell.idx_recipe_bom_menu_code;
CREATE INDEX IF NOT EXISTS idx_recipe_bom_menu_id ON dailywell.recipe_bom (menu_id);

ALTER TABLE dailywell.ingredients_catalog DROP COLUMN item_code;
ALTER TABLE dailywell.menu_items DROP COLUMN menu_code;

COMMIT;
