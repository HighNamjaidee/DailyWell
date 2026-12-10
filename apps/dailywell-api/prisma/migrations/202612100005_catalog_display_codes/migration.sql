BEGIN;

ALTER TABLE dailywell.menu_categories ADD COLUMN product_prefix VARCHAR(20);
UPDATE dailywell.menu_categories SET product_prefix = 'C' || category_id::text;
ALTER TABLE dailywell.menu_categories
  ALTER COLUMN product_prefix SET NOT NULL,
  ADD CONSTRAINT menu_categories_product_prefix_format CHECK (product_prefix ~ '^[A-Z][A-Z0-9]{0,19}$'),
  ADD CONSTRAINT menu_categories_shop_product_prefix_key UNIQUE (shop_code, product_prefix);

CREATE FUNCTION dailywell.default_product_prefix() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  suffix INTEGER := 0;
  candidate TEXT;
BEGIN
  IF NEW.product_prefix IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('dailywell.product_prefix'), hashtext(NEW.shop_code));
    LOOP
      candidate := 'C' || NEW.category_id::text || CASE WHEN suffix=0 THEN '' ELSE 'X' || suffix::text END;
      EXIT WHEN NOT EXISTS (
        SELECT 1 FROM dailywell.menu_categories WHERE shop_code=NEW.shop_code AND product_prefix=candidate
      );
      suffix := suffix + 1;
    END LOOP;
    NEW.product_prefix := candidate;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER menu_categories_default_product_prefix
BEFORE INSERT ON dailywell.menu_categories
FOR EACH ROW EXECUTE FUNCTION dailywell.default_product_prefix();

INSERT INTO dailywell.menu_categories (shop_code, category_name)
SELECT DISTINCT m.shop_code, m.category
FROM dailywell.menu_items m
WHERE m.category_id IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM dailywell.menu_categories c
    WHERE c.shop_code=m.shop_code AND c.category_name=m.category AND NOT c.is_deleted
  );

UPDATE dailywell.menu_items m
SET category_id = (
  SELECT c.category_id FROM dailywell.menu_categories c
  WHERE c.shop_code=m.shop_code AND c.category_name=m.category AND NOT c.is_deleted
  ORDER BY c.category_id LIMIT 1
)
WHERE m.category_id IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM dailywell.menu_items m
    LEFT JOIN dailywell.menu_categories c
      ON c.category_id=m.category_id AND c.shop_code=m.shop_code
    WHERE c.category_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Cannot assign product codes: invalid menu category';
  END IF;
END;
$$;

ALTER TABLE dailywell.menu_items ADD COLUMN product_number BIGINT;
WITH numbered AS (
  SELECT menu_id, row_number() OVER (PARTITION BY shop_code, category_id ORDER BY menu_id) AS number
  FROM dailywell.menu_items WHERE NOT is_deleted
)
UPDATE dailywell.menu_items m SET product_number=numbered.number
FROM numbered WHERE numbered.menu_id=m.menu_id;

CREATE UNIQUE INDEX menu_items_active_product_number_key
  ON dailywell.menu_items (shop_code, category_id, product_number)
  WHERE NOT is_deleted;
ALTER TABLE dailywell.menu_items
  ADD CONSTRAINT menu_items_active_product_number_check
  CHECK (is_deleted OR (category_id IS NOT NULL AND product_number IS NOT NULL AND product_number > 0));

CREATE FUNCTION dailywell.assign_product_number() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  chosen_category BIGINT;
BEGIN
  IF NEW.is_deleted THEN
    NEW.product_number := NULL;
    RETURN NEW;
  END IF;

  IF NEW.category_id IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext(NEW.shop_code), hashtext(NEW.category));
    SELECT category_id INTO chosen_category FROM dailywell.menu_categories
    WHERE shop_code=NEW.shop_code AND category_name=NEW.category AND NOT is_deleted
    ORDER BY category_id LIMIT 1;
    IF chosen_category IS NULL THEN
      INSERT INTO dailywell.menu_categories (shop_code, category_name)
      VALUES (NEW.shop_code, NEW.category) RETURNING category_id INTO chosen_category;
    END IF;
    NEW.category_id := chosen_category;
  END IF;

  PERFORM 1 FROM dailywell.menu_categories
  WHERE shop_code=NEW.shop_code AND category_id=NEW.category_id AND NOT is_deleted
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Category not found for product';
  END IF;

  IF TG_OP = 'INSERT' OR OLD.is_deleted OR NEW.shop_code IS DISTINCT FROM OLD.shop_code
     OR NEW.category_id IS DISTINCT FROM OLD.category_id OR OLD.product_number IS NULL THEN
    SELECT COALESCE(MIN(candidate), 1) INTO NEW.product_number
    FROM generate_series(1, (
      SELECT COUNT(*) + 1 FROM dailywell.menu_items
      WHERE shop_code=NEW.shop_code AND category_id=NEW.category_id AND NOT is_deleted
    )) candidate
    WHERE NOT EXISTS (
      SELECT 1 FROM dailywell.menu_items m
      WHERE m.shop_code=NEW.shop_code AND m.category_id=NEW.category_id
        AND NOT m.is_deleted AND m.product_number=candidate AND m.menu_id<>NEW.menu_id
    );
  ELSE
    NEW.product_number := OLD.product_number;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER menu_items_assign_product_number
BEFORE INSERT OR UPDATE OF shop_code, category_id, category, is_deleted, product_number
ON dailywell.menu_items
FOR EACH ROW EXECUTE FUNCTION dailywell.assign_product_number();

COMMIT;
