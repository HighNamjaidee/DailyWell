ALTER TABLE dailywell.tenants
  ADD COLUMN shop_description TEXT,
  ADD COLUMN shop_icon_url TEXT,
  ADD COLUMN contact_phone VARCHAR(40),
  ADD COLUMN contact_email VARCHAR(180),
  ADD COLUMN website_url TEXT;