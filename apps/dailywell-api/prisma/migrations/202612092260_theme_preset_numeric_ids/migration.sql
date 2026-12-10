BEGIN;

DROP TRIGGER IF EXISTS copy_system_theme_after_shop_insert ON dailywell.tenants;

ALTER TABLE dailywell.theme_presets
  DROP CONSTRAINT IF EXISTS theme_presets_preset_code_key,
  DROP COLUMN IF EXISTS preset_code;

CREATE OR REPLACE FUNCTION dailywell.copy_system_theme_to_new_shop() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO dailywell.theme_presets
    (shop_code, branch_code, preset_name, theme_mode, primary_set,
     primary_token, primary_hex, secondary_token, secondary_hex, font_size_px,
     text_primary_hex, text_secondary_hex, button_text_hex, radius_card, radius_elem,
     shadow_mode, depth_lift, is_active)
  SELECT NEW.shop_code, 'ALL', preset_name, theme_mode, primary_set, primary_token,
    primary_hex, secondary_token, secondary_hex, font_size_px, text_primary_hex,
    text_secondary_hex, button_text_hex, radius_card, radius_elem, shadow_mode,
    depth_lift, TRUE
  FROM dailywell.system_theme_defaults WHERE id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'System default theme is not configured';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER copy_system_theme_after_shop_insert
AFTER INSERT ON dailywell.tenants
FOR EACH ROW EXECUTE FUNCTION dailywell.copy_system_theme_to_new_shop();

COMMIT;
