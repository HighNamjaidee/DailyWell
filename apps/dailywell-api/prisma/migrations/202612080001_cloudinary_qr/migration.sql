ALTER TABLE dailywell.tenants
  ADD COLUMN IF NOT EXISTS cloudinary_folder VARCHAR(255);

ALTER TABLE dailywell.tenants
  ADD COLUMN IF NOT EXISTS cloudinary_cloud_name VARCHAR(128),
  ADD COLUMN IF NOT EXISTS cloudinary_api_key VARCHAR(128),
  ADD COLUMN IF NOT EXISTS cloudinary_api_secret_encrypted TEXT;

ALTER TABLE dailywell.tenants
  DROP COLUMN IF EXISTS google_drive_folder_id;
