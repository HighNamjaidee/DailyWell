CREATE TABLE dailywell.system_theme_defaults (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  preset_name VARCHAR(120) NOT NULL,
  theme_mode VARCHAR(16) NOT NULL CHECK (theme_mode IN ('light', 'dark')),
  primary_set VARCHAR(32) NOT NULL,
  primary_token VARCHAR(32) NOT NULL,
  primary_hex VARCHAR(16) NOT NULL,
  secondary_token VARCHAR(32) NOT NULL,
  secondary_hex VARCHAR(16) NOT NULL,
  font_size_px INTEGER NOT NULL CHECK (font_size_px BETWEEN 12 AND 28),
  text_primary_hex VARCHAR(16) NOT NULL,
  text_secondary_hex VARCHAR(16) NOT NULL,
  button_text_hex VARCHAR(16) NOT NULL,
  radius_card VARCHAR(16) NOT NULL,
  radius_elem VARCHAR(16) NOT NULL,
  shadow_mode VARCHAR(16) NOT NULL CHECK (shadow_mode IN ('soft', 'gentle', 'none')),
  depth_lift INTEGER NOT NULL CHECK (depth_lift BETWEEN 0 AND 12),
  updated_by VARCHAR(60),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO dailywell.system_theme_defaults
  (id, preset_name, theme_mode, primary_set, primary_token, primary_hex,
   secondary_token, secondary_hex, font_size_px, text_primary_hex, text_secondary_hex,
   button_text_hex, radius_card, radius_elem, shadow_mode, depth_lift)
VALUES
  (1, 'DailyWell Emerald Default', 'light', 'emerald', '--brand-400', '#50C878',
   '--cut-accent', '#DFB7A5', 16, '#00280E', '#005527', '#00280E', '14px', '10px', 'soft', 4);

CREATE FUNCTION dailywell.copy_system_theme_to_new_shop() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO dailywell.theme_presets
    (preset_code, shop_code, branch_code, preset_name, theme_mode, primary_set,
     primary_token, primary_hex, secondary_token, secondary_hex, font_size_px,
     text_primary_hex, text_secondary_hex, button_text_hex, radius_card, radius_elem,
     shadow_mode, depth_lift, is_active)
  SELECT 'THM-' || replace(gen_random_uuid()::text, '-', ''), NEW.shop_code, 'ALL',
    preset_name, theme_mode, primary_set, primary_token, primary_hex, secondary_token,
    secondary_hex, font_size_px, text_primary_hex, text_secondary_hex, button_text_hex,
    radius_card, radius_elem, shadow_mode, depth_lift, TRUE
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