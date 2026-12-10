ALTER TABLE dailywell.menu_categories
  DROP COLUMN IF EXISTS category_code;

ALTER TABLE dailywell.menu_tags
  DROP COLUMN IF EXISTS tag_code;
