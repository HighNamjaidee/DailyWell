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
SELECT 'SHP-DAILYWELL', sample.category_name, sample.sort_order
FROM sample
WHERE NOT EXISTS (
  SELECT 1
  FROM dailywell.menu_categories existing
  WHERE existing.shop_code = 'SHP-DAILYWELL'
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
SELECT 'SHP-DAILYWELL', sample.tag_name, sample.sort_order
FROM sample
WHERE NOT EXISTS (
  SELECT 1
  FROM dailywell.menu_tags existing
  WHERE existing.shop_code = 'SHP-DAILYWELL'
    AND existing.tag_name = sample.tag_name
    AND existing.is_deleted = FALSE
);

WITH sample(item_name, item_scope, recipe_unit, unit_cost) AS (
  VALUES
    ('เบสน้ำจิ้มซีฟู้ดมะนาวสด', 'INGREDIENT', 'ml', 0.188),
    ('พริกป่นคั่วหอม', 'INGREDIENT', 'g', 0.15),
    ('ขวดซอส 150ml + ฝาซีล', 'PACKAGING', 'ขวด', 2.13),
    ('อกไก่ซูวีหั่นเต๋า', 'INGREDIENT', 'g', 0.18),
    ('อะโวคาโดสดคัดพิเศษ', 'INGREDIENT', 'g', 0.24),
    ('ผักสลัดออร์แกนิกผสม', 'INGREDIENT', 'g', 0.14),
    ('น้ำสลัดงาคั่วสูตร Daily Well', 'INGREDIENT', 'ml', 0.22),
    ('กล่องสลัดบาร์ ไซส์ M + ช้อนส้อม', 'PACKAGING', 'ชุด', 3.85),
    ('ชุดวัตถุดิบปิ่นโต 20 วัน (สลัด M + โปรตีน)', 'INGREDIENT', 'แพ็ก', 944.52),
    ('บรรจุภัณฑ์ปิ่นโต 20 วัน (กล่อง + ถุง)', 'PACKAGING', 'ชุด', 77.00),
    ('มะม่วงน้ำดอกไม้สุก', 'INGREDIENT', 'g', 0.15),
    ('น้ำเชื่อมช่อดอกมะพร้าว', 'INGREDIENT', 'ml', 0.16),
    ('เนื้อมังคุดคัดสดตามฤดูกาล', 'INGREDIENT', 'g', 0.17),
    ('กรีกโยเกิร์ตโฮมเมดไขมันต่ำ', 'INGREDIENT', 'g', 0.16),
    ('ถ้วยคราฟท์ + ช้อนไม้', 'PACKAGING', 'ชุด', 3.50),
    ('สตรอว์เบอร์รีสดโครงการหลวง', 'INGREDIENT', 'g', 0.23),
    ('เบสนมสดโฮมเมด', 'INGREDIENT', 'ml', 0.11)
)
INSERT INTO dailywell.ingredients_catalog (
  shop_code, item_name, item_scope, purchase_unit, purchase_cost_thb,
  pack_to_recipe_qty, recipe_unit, yield_percent
)
SELECT
  'SHP-DAILYWELL', sample.item_name, sample.item_scope, sample.recipe_unit,
  sample.unit_cost, 1, sample.recipe_unit, 100
FROM sample
WHERE NOT EXISTS (
  SELECT 1
  FROM dailywell.ingredients_catalog existing
  WHERE existing.shop_code = 'SHP-DAILYWELL'
    AND existing.item_name = sample.item_name
    AND existing.is_deleted = FALSE
);

WITH sample(
  menu_name, category_name, container_type, serving_unit, price,
  target_gp_percent, image_url, description, seasons
) AS (
  VALUES
    (
      'น้ำจิ้มซีฟู้ดพริกป่นคั่ว (6g)', 'น้ำสลัดและน้ำจิ้ม', 'BOTTLE', 'ขวด',
      59, 47, 'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=600&q=80',
      'น้ำจิ้มซีฟู้ดรสจัดจ้าน เติมพริกป่นคั่วหอม 6 กรัม',
      '["YEAR_ROUND"]'::jsonb
    ),
    (
      'โปรโมชั่นผูกปิ่นโต (เหมาจ่ายรายเดือน จ.–ศ.)', 'แพ็กเกจและโปรโมชั่น', 'BOX', 'ชุด',
      1390, 30, 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=600&q=80',
      'สลัดบาร์ ไซส์ M สูตรใหม่ + โปรตีนหลัก (ไก่/ไข่/เต้าหู้) รวม 20 วัน/เดือน',
      '["YEAR_ROUND"]'::jsonb
    ),
    (
      'สลัดอกไก่ซูวีอะโวคาโด', 'สลัดและอาหารจานหลัก', 'BOX', 'กล่อง',
      119, 50, 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=600&q=80',
      'อกไก่ซูวีนุ่มฉ่ำจับคู่กับอะโวคาโดสดและผักสลัดออร์แกนิก พร้อมน้ำสลัดงาคั่ว',
      '["YEAR_ROUND"]'::jsonb
    ),
    (
      'ไอศกรีมซอร์เบต์มะม่วงน้ำดอกไม้', 'ไอศกรีมและของหวานตามฤดูกาล', 'CUP', 'ถ้วย',
      69, 52, 'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=600&q=80',
      'ซอร์เบต์คลายร้อนจากมะม่วงน้ำดอกไม้สุกหอมหวาน ผสานน้ำเชื่อมช่อดอกมะพร้าว',
      '["SUMMER"]'::jsonb
    ),
    (
      'ไอศกรีมกรีกโยเกิร์ตมังคุดสด', 'ไอศกรีมและของหวานตามฤดูกาล', 'CUP', 'ถ้วย',
      75, 50, 'https://images.unsplash.com/photo-1501443762994-82bd5dace89a?auto=format&fit=crop&w=600&q=80',
      'เนื้อมังคุดคัดสดรสหวานอมเปรี้ยวผสานกรีกโยเกิร์ตโฮมเมดไขมันต่ำ',
      '["RAINY"]'::jsonb
    ),
    (
      'ไอศกรีมนมสดสตรอว์เบอร์รีโครงการหลวง', 'ไอศกรีมและของหวานตามฤดูกาล', 'CUP', 'ถ้วย',
      79, 50, 'https://images.unsplash.com/photo-1497034825429-c343d7c6a68f?auto=format&fit=crop&w=600&q=80',
      'ไอศกรีมนมสดเนื้อละมุนผสานสตรอว์เบอร์รีสดโครงการหลวงประจำฤดูหนาว',
      '["WINTER"]'::jsonb
    )
)
INSERT INTO dailywell.menu_items (
  shop_code, menu_name, category, category_id, container_type, serving_unit,
  pos_price_thb, delivery_price_thb, target_gp_percent, image_url, description,
  seasons, is_active
)
SELECT
  'SHP-DAILYWELL', sample.menu_name, sample.category_name, category.category_id,
  sample.container_type, sample.serving_unit, sample.price, sample.price,
  sample.target_gp_percent, sample.image_url, sample.description, sample.seasons, TRUE
FROM sample
JOIN LATERAL (
  SELECT category_id
  FROM dailywell.menu_categories
  WHERE shop_code = 'SHP-DAILYWELL'
    AND category_name = sample.category_name
    AND is_deleted = FALSE
    AND is_active = TRUE
  ORDER BY category_id
  LIMIT 1
) category ON TRUE
WHERE NOT EXISTS (
  SELECT 1
  FROM dailywell.menu_items existing
  WHERE existing.shop_code = 'SHP-DAILYWELL'
    AND existing.menu_name = sample.menu_name
    AND existing.is_deleted = FALSE
);

WITH sample(menu_name, item_name, qty_per_unit, recipe_unit) AS (
  VALUES
    ('น้ำจิ้มซีฟู้ดพริกป่นคั่ว (6g)', 'เบสน้ำจิ้มซีฟู้ดมะนาวสด', 150, 'ml'),
    ('น้ำจิ้มซีฟู้ดพริกป่นคั่ว (6g)', 'พริกป่นคั่วหอม', 6, 'g'),
    ('น้ำจิ้มซีฟู้ดพริกป่นคั่ว (6g)', 'ขวดซอส 150ml + ฝาซีล', 1, 'ขวด'),
    ('โปรโมชั่นผูกปิ่นโต (เหมาจ่ายรายเดือน จ.–ศ.)', 'ชุดวัตถุดิบปิ่นโต 20 วัน (สลัด M + โปรตีน)', 1, 'แพ็ก'),
    ('โปรโมชั่นผูกปิ่นโต (เหมาจ่ายรายเดือน จ.–ศ.)', 'บรรจุภัณฑ์ปิ่นโต 20 วัน (กล่อง + ถุง)', 1, 'ชุด'),
    ('สลัดอกไก่ซูวีอะโวคาโด', 'อกไก่ซูวีหั่นเต๋า', 150, 'g'),
    ('สลัดอกไก่ซูวีอะโวคาโด', 'อะโวคาโดสดคัดพิเศษ', 60, 'g'),
    ('สลัดอกไก่ซูวีอะโวคาโด', 'ผักสลัดออร์แกนิกผสม', 90, 'g'),
    ('สลัดอกไก่ซูวีอะโวคาโด', 'น้ำสลัดงาคั่วสูตร Daily Well', 35, 'ml'),
    ('สลัดอกไก่ซูวีอะโวคาโด', 'กล่องสลัดบาร์ ไซส์ M + ช้อนส้อม', 1, 'ชุด'),
    ('ไอศกรีมซอร์เบต์มะม่วงน้ำดอกไม้', 'มะม่วงน้ำดอกไม้สุก', 120, 'g'),
    ('ไอศกรีมซอร์เบต์มะม่วงน้ำดอกไม้', 'น้ำเชื่อมช่อดอกมะพร้าว', 35, 'ml'),
    ('ไอศกรีมซอร์เบต์มะม่วงน้ำดอกไม้', 'ถ้วยคราฟท์ + ช้อนไม้', 1, 'ชุด'),
    ('ไอศกรีมกรีกโยเกิร์ตมังคุดสด', 'เนื้อมังคุดคัดสดตามฤดูกาล', 110, 'g'),
    ('ไอศกรีมกรีกโยเกิร์ตมังคุดสด', 'กรีกโยเกิร์ตโฮมเมดไขมันต่ำ', 80, 'g'),
    ('ไอศกรีมกรีกโยเกิร์ตมังคุดสด', 'ถ้วยคราฟท์ + ช้อนไม้', 1, 'ชุด'),
    ('ไอศกรีมนมสดสตรอว์เบอร์รีโครงการหลวง', 'สตรอว์เบอร์รีสดโครงการหลวง', 100, 'g'),
    ('ไอศกรีมนมสดสตรอว์เบอร์รีโครงการหลวง', 'เบสนมสดโฮมเมด', 110, 'ml'),
    ('ไอศกรีมนมสดสตรอว์เบอร์รีโครงการหลวง', 'ถ้วยคราฟท์ + ช้อนไม้', 1, 'ชุด')
)
INSERT INTO dailywell.recipe_bom (
  shop_code, menu_id, ingredient_id, qty_per_unit, recipe_unit
)
SELECT 'SHP-DAILYWELL', menu.menu_id, ingredient.ingredient_id, sample.qty_per_unit, sample.recipe_unit
FROM sample
JOIN dailywell.menu_items menu
  ON menu.shop_code = 'SHP-DAILYWELL'
 AND menu.menu_name = sample.menu_name
 AND menu.is_deleted = FALSE
JOIN dailywell.ingredients_catalog ingredient
  ON ingredient.shop_code = 'SHP-DAILYWELL'
 AND ingredient.item_name = sample.item_name
 AND ingredient.is_deleted = FALSE
WHERE NOT EXISTS (
  SELECT 1
  FROM dailywell.recipe_bom existing
  WHERE existing.shop_code = 'SHP-DAILYWELL'
    AND existing.menu_id = menu.menu_id
    AND existing.ingredient_id = ingredient.ingredient_id
    AND existing.is_deleted = FALSE
);

WITH sample(menu_name, tag_name) AS (
  VALUES
    ('น้ำจิ้มซีฟู้ดพริกป่นคั่ว (6g)', '#ขายดี'),
    ('น้ำจิ้มซีฟู้ดพริกป่นคั่ว (6g)', '#เจ'),
    ('โปรโมชั่นผูกปิ่นโต (เหมาจ่ายรายเดือน จ.–ศ.)', '#ขายดี'),
    ('โปรโมชั่นผูกปิ่นโต (เหมาจ่ายรายเดือน จ.–ศ.)', '#โปรโมชั่น'),
    ('สลัดอกไก่ซูวีอะโวคาโด', '#ขายดี'),
    ('ไอศกรีมซอร์เบต์มะม่วงน้ำดอกไม้', '#ตามฤดูกาล'),
    ('ไอศกรีมซอร์เบต์มะม่วงน้ำดอกไม้', '#เจ'),
    ('ไอศกรีมกรีกโยเกิร์ตมังคุดสด', '#ตามฤดูกาล'),
    ('ไอศกรีมกรีกโยเกิร์ตมังคุดสด', '#ขายดี'),
    ('ไอศกรีมนมสดสตรอว์เบอร์รีโครงการหลวง', '#ตามฤดูกาล'),
    ('ไอศกรีมนมสดสตรอว์เบอร์รีโครงการหลวง', '#แนะนำ')
)
INSERT INTO dailywell.menu_item_tags (menu_id, tag_id, shop_code)
SELECT menu.menu_id, tag.tag_id, 'SHP-DAILYWELL'
FROM sample
JOIN dailywell.menu_items menu
  ON menu.shop_code = 'SHP-DAILYWELL'
 AND menu.menu_name = sample.menu_name
 AND menu.is_deleted = FALSE
JOIN dailywell.menu_tags tag
  ON tag.shop_code = 'SHP-DAILYWELL'
 AND tag.tag_name = sample.tag_name
 AND tag.is_deleted = FALSE
ON CONFLICT (menu_id, tag_id) DO NOTHING;

UPDATE dailywell.menu_items menu
SET prep_steps = jsonb_build_array(
  'ผสม {{ing:' || seafood.ingredient_id || '}} เข้ากับ {{ing:' || chili.ingredient_id || '}} คนให้เข้ากันจนพริกป่นกระจายทั่วน้ำจิ้ม',
  'บรรจุลงใน {{ing:' || bottle.ingredient_id || '}} ปิดฝาซีลให้สนิทและติดฉลากวันที่ผลิต'
)
FROM dailywell.ingredients_catalog seafood, dailywell.ingredients_catalog chili, dailywell.ingredients_catalog bottle
WHERE menu.shop_code = 'SHP-DAILYWELL'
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
WHERE menu.shop_code = 'SHP-DAILYWELL'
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
WHERE menu.shop_code = 'SHP-DAILYWELL'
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
WHERE menu.shop_code = 'SHP-DAILYWELL'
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
WHERE menu.shop_code = 'SHP-DAILYWELL'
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
WHERE menu.shop_code = 'SHP-DAILYWELL'
  AND menu.menu_name = 'ไอศกรีมนมสดสตรอว์เบอร์รีโครงการหลวง'
  AND strawberry.shop_code = menu.shop_code AND strawberry.item_name = 'สตรอว์เบอร์รีสดโครงการหลวง'
  AND milk.shop_code = menu.shop_code AND milk.item_name = 'เบสนมสดโฮมเมด'
  AND packaging.shop_code = menu.shop_code AND packaging.item_name = 'ถ้วยคราฟท์ + ช้อนไม้';

COMMIT;
