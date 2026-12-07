CREATE TABLE IF NOT EXISTS users (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  role TEXT NOT NULL DEFAULT 'shopkeeper' CHECK (role IN ('admin', 'shopkeeper')),
  shopkeeper_name TEXT NOT NULL DEFAULT '',
  shop_location TEXT NOT NULL DEFAULT ''
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS shopkeeper_name TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS shop_location TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS barcode_catalog (
  barcode TEXT PRIMARY KEY CHECK (char_length(barcode) BETWEEN 4 AND 64),
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS barcode_catalog_name_idx ON barcode_catalog (LOWER(name));

CREATE TABLE IF NOT EXISTS products (
  product_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  barcode TEXT NOT NULL,
  name TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Dairy',
  description TEXT NOT NULL DEFAULT '',
  shelf_life_days INTEGER CHECK (shelf_life_days IS NULL OR shelf_life_days > 0),
  unit_price NUMERIC(10, 2) CHECK (unit_price IS NULL OR unit_price > 0),
  quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, barcode)
);

CREATE TABLE IF NOT EXISTS scans (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
  device_id TEXT,
  barcode TEXT NOT NULL,
  scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sales (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  total NUMERIC(20, 2) NOT NULL CHECK (total >= 0)
);

CREATE TABLE IF NOT EXISTS sale_items (
  sale_id BIGINT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  barcode TEXT NOT NULL,
  product_name TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),
  line_total NUMERIC(20, 2) NOT NULL CHECK (line_total >= 0),
  PRIMARY KEY (sale_id, barcode)
);

-- Upgrade an earlier install that stored scans by anonymous device ID.
ALTER TABLE scans ADD COLUMN IF NOT EXISTS user_id BIGINT REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE scans ALTER COLUMN device_id DROP NOT NULL;
CREATE INDEX IF NOT EXISTS scans_user_scanned_idx ON scans (user_id, scanned_at DESC);
CREATE INDEX IF NOT EXISTS sales_user_generated_idx ON sales (user_id, generated_at DESC);
CREATE INDEX IF NOT EXISTS sale_items_barcode_idx ON sale_items (barcode);
CREATE INDEX IF NOT EXISTS products_user_name_idx ON products (user_id, LOWER(name));
CREATE INDEX IF NOT EXISTS products_user_quantity_idx ON products (user_id, quantity);

ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'shopkeeper' CHECK (role IN ('admin', 'shopkeeper'));
UPDATE users SET role = CASE WHEN is_admin THEN 'admin' ELSE 'shopkeeper' END;
