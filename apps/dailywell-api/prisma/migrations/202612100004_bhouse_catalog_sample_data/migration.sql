BEGIN;

WITH sample(category_name, sort_order) AS (
  VALUES
    ('สลัดและอาหารจานหลัก', 1),
    ('น้ำสลัดและน้ำจิ้ม', 2),
    ('แพ็กเกจและโปรโมชั่น', 3),
    ('ไอศกรีมและของหวานตามฤดูกาล', 4),
    ('เครื่องดื่มสมุนไพรและผลไม้', 5)
)
INSERT INTO dailywell.menu_categories (shop_code, category_name, sort_order)
SELECT 'SHP-BHOUSE', sample.category_name, sample.sort_order
FROM sample
WHERE NOT EXISTS (
  SELECT 1
  FROM dailywell.menu_categories existing
  WHERE existing.shop_code = 'SHP-BHOUSE'
    AND existing.category_name = sample.category_name
    AND existing.is_deleted = FALSE
);

WITH sample(tag_name, sort_order) AS (
  VALUES
    ('#ขายดี', 1),
    ('#ตามฤดูกาล', 2),
    ('#เจ', 3),
    ('#โปรโมชั่น', 4),
    ('#แนะนำ', 5)
)
INSERT INTO dailywell.menu_tags (shop_code, tag_name, sort_order)
SELECT 'SHP-BHOUSE', sample.tag_name, sample.sort_order
FROM sample
WHERE NOT EXISTS (
  SELECT 1
  FROM dailywell.menu_tags existing
  WHERE existing.shop_code = 'SHP-BHOUSE'
    AND existing.tag_name = sample.tag_name
    AND existing.is_deleted = FALSE
);

INSERT INTO dailywell.ingredients_catalog (
  shop_code, item_name, item_scope, purchase_unit, purchase_cost_thb,
  pack_to_recipe_qty, recipe_unit, yield_percent, image_url
)
SELECT
  'SHP-BHOUSE', source.item_name, source.item_scope, source.purchase_unit,
  source.purchase_cost_thb, source.pack_to_recipe_qty, source.recipe_unit,
  source.yield_percent, source.image_url
FROM dailywell.ingredients_catalog source
WHERE source.shop_code = 'SHP-DAILYWELL'
  AND source.is_deleted = FALSE
  AND EXISTS (
    SELECT 1
    FROM dailywell.recipe_bom bom
    JOIN dailywell.menu_items menu
      ON menu.menu_id = bom.menu_id
     AND menu.shop_code = bom.shop_code
    WHERE bom.shop_code = 'SHP-DAILYWELL'
      AND bom.ingredient_id = source.ingredient_id
      AND bom.is_deleted = FALSE
      AND menu.menu_name IN (
        'น้ำจิ้มซีฟู้ดพริกป่นคั่ว (6g)',
        'โปรโมชั่นผูกปิ่นโต (เหมาจ่ายรายเดือน จ.–ศ.)',
        'สลัดอกไก่ซูวีอะโวคาโด',
        'ไอศกรีมซอร์เบต์มะม่วงน้ำดอกไม้',
        'ไอศกรีมกรีกโยเกิร์ตมังคุดสด',
        'ไอศกรีมนมสดสตรอว์เบอร์รีโครงการหลวง'
      )
  )
  AND NOT EXISTS (
    SELECT 1
    FROM dailywell.ingredients_catalog existing
    WHERE existing.shop_code = 'SHP-BHOUSE'
      AND existing.item_name = source.item_name
      AND existing.is_deleted = FALSE
  );

INSERT INTO dailywell.menu_items (
  shop_code, menu_name, category, category_id, container_type, serving_unit,
  pos_price_thb, delivery_price_thb, target_gp_percent, image_url, description,
  seasons, is_active
)
SELECT
  'SHP-BHOUSE', source.menu_name, source.category, category.category_id,
  source.container_type, source.serving_unit, source.pos_price_thb,
  source.delivery_price_thb, source.target_gp_percent, source.image_url,
  source.description, source.seasons, source.is_active
FROM dailywell.menu_items source
JOIN dailywell.menu_categories category
  ON category.shop_code = 'SHP-BHOUSE'
 AND category.category_name = source.category
 AND category.is_deleted = FALSE
 AND category.is_active = TRUE
WHERE source.shop_code = 'SHP-DAILYWELL'
  AND source.is_deleted = FALSE
  AND source.menu_name IN (
    'น้ำจิ้มซีฟู้ดพริกป่นคั่ว (6g)',
    'โปรโมชั่นผูกปิ่นโต (เหมาจ่ายรายเดือน จ.–ศ.)',
    'สลัดอกไก่ซูวีอะโวคาโด',
    'ไอศกรีมซอร์เบต์มะม่วงน้ำดอกไม้',
    'ไอศกรีมกรีกโยเกิร์ตมังคุดสด',
    'ไอศกรีมนมสดสตรอว์เบอร์รีโครงการหลวง'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM dailywell.menu_items existing
    WHERE existing.shop_code = 'SHP-BHOUSE'
      AND existing.menu_name = source.menu_name
      AND existing.is_deleted = FALSE
  );

INSERT INTO dailywell.recipe_bom (
  shop_code, menu_id, ingredient_id, qty_per_unit, recipe_unit, waste_percent
)
SELECT
  'SHP-BHOUSE', target_menu.menu_id, target_ingredient.ingredient_id,
  source_bom.qty_per_unit, source_bom.recipe_unit, source_bom.waste_percent
FROM dailywell.recipe_bom source_bom
JOIN dailywell.menu_items source_menu
  ON source_menu.menu_id = source_bom.menu_id
 AND source_menu.shop_code = source_bom.shop_code
JOIN dailywell.ingredients_catalog source_ingredient
  ON source_ingredient.ingredient_id = source_bom.ingredient_id
 AND source_ingredient.shop_code = source_bom.shop_code
JOIN dailywell.menu_items target_menu
  ON target_menu.shop_code = 'SHP-BHOUSE'
 AND target_menu.menu_name = source_menu.menu_name
 AND target_menu.is_deleted = FALSE
JOIN dailywell.ingredients_catalog target_ingredient
  ON target_ingredient.shop_code = 'SHP-BHOUSE'
 AND target_ingredient.item_name = source_ingredient.item_name
 AND target_ingredient.is_deleted = FALSE
WHERE source_bom.shop_code = 'SHP-DAILYWELL'
  AND source_bom.is_deleted = FALSE
  AND source_menu.menu_name IN (
    'น้ำจิ้มซีฟู้ดพริกป่นคั่ว (6g)',
    'โปรโมชั่นผูกปิ่นโต (เหมาจ่ายรายเดือน จ.–ศ.)',
    'สลัดอกไก่ซูวีอะโวคาโด',
    'ไอศกรีมซอร์เบต์มะม่วงน้ำดอกไม้',
    'ไอศกรีมกรีกโยเกิร์ตมังคุดสด',
    'ไอศกรีมนมสดสตรอว์เบอร์รีโครงการหลวง'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM dailywell.recipe_bom existing
    WHERE existing.shop_code = 'SHP-BHOUSE'
      AND existing.menu_id = target_menu.menu_id
      AND existing.ingredient_id = target_ingredient.ingredient_id
      AND existing.is_deleted = FALSE
  );

INSERT INTO dailywell.menu_item_tags (menu_id, tag_id, shop_code)
SELECT target_menu.menu_id, target_tag.tag_id, 'SHP-BHOUSE'
FROM dailywell.menu_item_tags source_link
JOIN dailywell.menu_items source_menu
  ON source_menu.menu_id = source_link.menu_id
 AND source_menu.shop_code = source_link.shop_code
JOIN dailywell.menu_tags source_tag
  ON source_tag.tag_id = source_link.tag_id
 AND source_tag.shop_code = source_link.shop_code
JOIN dailywell.menu_items target_menu
  ON target_menu.shop_code = 'SHP-BHOUSE'
 AND target_menu.menu_name = source_menu.menu_name
 AND target_menu.is_deleted = FALSE
JOIN dailywell.menu_tags target_tag
  ON target_tag.shop_code = 'SHP-BHOUSE'
 AND target_tag.tag_name = source_tag.tag_name
 AND target_tag.is_deleted = FALSE
WHERE source_link.shop_code = 'SHP-DAILYWELL'
  AND source_menu.menu_name IN (
    'น้ำจิ้มซีฟู้ดพริกป่นคั่ว (6g)',
    'โปรโมชั่นผูกปิ่นโต (เหมาจ่ายรายเดือน จ.–ศ.)',
    'สลัดอกไก่ซูวีอะโวคาโด',
    'ไอศกรีมซอร์เบต์มะม่วงน้ำดอกไม้',
    'ไอศกรีมกรีกโยเกิร์ตมังคุดสด',
    'ไอศกรีมนมสดสตรอว์เบอร์รีโครงการหลวง'
  )
ON CONFLICT (menu_id, tag_id) DO NOTHING;

UPDATE dailywell.menu_items menu
SET prep_steps = jsonb_build_array(
  'ผสม {{ing:' || seafood.ingredient_id || '}} เข้ากับ {{ing:' || chili.ingredient_id || '}} คนให้เข้ากันจนพริกป่นกระจายทั่วน้ำจิ้ม',
  'บรรจุลงใน {{ing:' || bottle.ingredient_id || '}} ปิดฝาซีลให้สนิทและติดฉลากวันที่ผลิต'
)
FROM dailywell.ingredients_catalog seafood, dailywell.ingredients_catalog chili, dailywell.ingredients_catalog bottle
WHERE menu.shop_code = 'SHP-BHOUSE'
  AND menu.menu_name = 'น้ำจิ้มซีฟู้ดพริกป่นคั่ว (6g)'
  AND seafood.shop_code = menu.shop_code AND seafood.item_name = 'เบสน้ำจิ้มซีฟู้ดมะนาวสด'
  AND chili.shop_code = menu.shop_code AND chili.item_name = 'พริกป่นคั่วหอม'
  AND bottle.shop_code = menu.shop_code AND bottle.item_name = 'ขวดซอส 150ml + ฝาซีล';

UPDATE dailywell.menu_items menu
SET prep_steps = jsonb_build_array(
  'จัดเตรียม {{ing:' || ingredients.ingredient_id || '}} ตามตารางเมนูรอบวัน จ.–ศ. รวม 20 วัน/เดือน',
  'ตรวจสอบความครบถ้วนและบรรจุลงใน {{ing:' || packaging.ingredient_id || '}} ก่อนจัดส่งรอบเช้า'
)
FROM dailywell.ingredients_catalog ingredients, dailywell.ingredients_catalog packaging
WHERE menu.shop_code = 'SHP-BHOUSE'
  AND menu.menu_name = 'โปรโมชั่นผูกปิ่นโต (เหมาจ่ายรายเดือน จ.–ศ.)'
  AND ingredients.shop_code = menu.shop_code AND ingredients.item_name = 'ชุดวัตถุดิบปิ่นโต 20 วัน (สลัด M + โปรตีน)'
  AND packaging.shop_code = menu.shop_code AND packaging.item_name = 'บรรจุภัณฑ์ปิ่นโต 20 วัน (กล่อง + ถุง)';

UPDATE dailywell.menu_items menu
SET prep_steps = jsonb_build_array(
  'จัดเรียง {{ing:' || greens.ingredient_id || '}} ลงใน {{ing:' || packaging.ingredient_id || '}} ให้กระจายทั่วกล่อง',
  'วาง {{ing:' || chicken.ingredient_id || '}} และหั่น {{ing:' || avocado.ingredient_id || '}} เรียงด้านบนอย่างสวยงาม',
  'แนบ {{ing:' || dressing.ingredient_id || '}} ก่อนปิดฝาพร้อมเสิร์ฟ'
)
FROM dailywell.ingredients_catalog greens, dailywell.ingredients_catalog packaging,
     dailywell.ingredients_catalog chicken, dailywell.ingredients_catalog avocado,
     dailywell.ingredients_catalog dressing
WHERE menu.shop_code = 'SHP-BHOUSE'
  AND menu.menu_name = 'สลัดอกไก่ซูวีอะโวคาโด'
  AND greens.shop_code = menu.shop_code AND greens.item_name = 'ผักสลัดออร์แกนิกผสม'
  AND packaging.shop_code = menu.shop_code AND packaging.item_name = 'กล่องสลัดบาร์ ไซส์ M + ช้อนส้อม'
  AND chicken.shop_code = menu.shop_code AND chicken.item_name = 'อกไก่ซูวีหั่นเต๋า'
  AND avocado.shop_code = menu.shop_code AND avocado.item_name = 'อะโวคาโดสดคัดพิเศษ'
  AND dressing.shop_code = menu.shop_code AND dressing.item_name = 'น้ำสลัดงาคั่วสูตร Daily Well';

UPDATE dailywell.menu_items menu
SET prep_steps = jsonb_build_array(
  'ปั่น {{ing:' || mango.ingredient_id || '}} กับ {{ing:' || nectar.ingredient_id || '}} ให้เนื้อเนียนละเอียด',
  'ปั่นเซ็ตตัวในเครื่องแล้วตักใส่ {{ing:' || packaging.ingredient_id || '}} พร้อมเสิร์ฟ'
)
FROM dailywell.ingredients_catalog mango, dailywell.ingredients_catalog nectar, dailywell.ingredients_catalog packaging
WHERE menu.shop_code = 'SHP-BHOUSE'
  AND menu.menu_name = 'ไอศกรีมซอร์เบต์มะม่วงน้ำดอกไม้'
  AND mango.shop_code = menu.shop_code AND mango.item_name = 'มะม่วงน้ำดอกไม้สุก'
  AND nectar.shop_code = menu.shop_code AND nectar.item_name = 'น้ำเชื่อมช่อดอกมะพร้าว'
  AND packaging.shop_code = menu.shop_code AND packaging.item_name = 'ถ้วยคราฟท์ + ช้อนไม้';

UPDATE dailywell.menu_items menu
SET prep_steps = jsonb_build_array(
  'เตรียม {{ing:' || mangosteen.ingredient_id || '}} ผสมกับ {{ing:' || yogurt.ingredient_id || '}} แล้วปั่นให้เข้ากัน',
  'ตักเสิร์ฟใน {{ing:' || packaging.ingredient_id || '}} ตกแต่งด้วยเนื้อมังคุดสด'
)
FROM dailywell.ingredients_catalog mangosteen, dailywell.ingredients_catalog yogurt, dailywell.ingredients_catalog packaging
WHERE menu.shop_code = 'SHP-BHOUSE'
  AND menu.menu_name = 'ไอศกรีมกรีกโยเกิร์ตมังคุดสด'
  AND mangosteen.shop_code = menu.shop_code AND mangosteen.item_name = 'เนื้อมังคุดคัดสดตามฤดูกาล'
  AND yogurt.shop_code = menu.shop_code AND yogurt.item_name = 'กรีกโยเกิร์ตโฮมเมดไขมันต่ำ'
  AND packaging.shop_code = menu.shop_code AND packaging.item_name = 'ถ้วยคราฟท์ + ช้อนไม้';

UPDATE dailywell.menu_items menu
SET prep_steps = jsonb_build_array(
  'บดหยาบ {{ing:' || strawberry.ingredient_id || '}} แล้วกวนรวมกับ {{ing:' || milk.ingredient_id || '}} จนได้เนื้อเนียน',
  'ตักลงใน {{ing:' || packaging.ingredient_id || '}} พร้อมเสิร์ฟ'
)
FROM dailywell.ingredients_catalog strawberry, dailywell.ingredients_catalog milk, dailywell.ingredients_catalog packaging
WHERE menu.shop_code = 'SHP-BHOUSE'
  AND menu.menu_name = 'ไอศกรีมนมสดสตรอว์เบอร์รีโครงการหลวง'
  AND strawberry.shop_code = menu.shop_code AND strawberry.item_name = 'สตรอว์เบอร์รีสดโครงการหลวง'
  AND milk.shop_code = menu.shop_code AND milk.item_name = 'เบสนมสดโฮมเมด'
  AND packaging.shop_code = menu.shop_code AND packaging.item_name = 'ถ้วยคราฟท์ + ช้อนไม้';

COMMIT;
