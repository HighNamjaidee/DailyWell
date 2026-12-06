ALTER TABLE dailywell.theme_presets
  ADD COLUMN IF NOT EXISTS button_text_hex VARCHAR(16) NOT NULL DEFAULT '#00280E';