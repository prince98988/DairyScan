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

CREATE TABLE IF NOT EXISTS products (
  barcode TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Dairy',
  description TEXT NOT NULL DEFAULT '',
  shelf_life_days INTEGER CHECK (shelf_life_days IS NULL OR shelf_life_days > 0),
  unit_price NUMERIC(10, 2) CHECK (unit_price IS NULL OR unit_price > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE products ADD COLUMN IF NOT EXISTS unit_price NUMERIC(10, 2) CHECK (unit_price IS NULL OR unit_price > 0);

-- Inventory counts are private to each account; never infer user identity from a client-supplied ID.
CREATE TABLE IF NOT EXISTS product_counts (
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  barcode TEXT NOT NULL REFERENCES products(barcode) ON DELETE CASCADE,
  quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, barcode)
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
CREATE INDEX IF NOT EXISTS products_name_idx ON products (LOWER(name));
CREATE INDEX IF NOT EXISTS product_counts_user_idx ON product_counts (user_id, updated_at DESC);

-- Small example catalog; replace or extend with your own verified product data.
INSERT INTO products (barcode, name, brand, category, description, shelf_life_days)
VALUES
  ('0123456789012', 'Whole Milk', 'Meadow & Co.', 'Milk', 'Creamy whole milk for everyday use.', 7),
  ('0123456789029', 'Greek Yogurt', 'Meadow & Co.', 'Yogurt', 'Thick, plain-style yogurt with a smooth texture.', 10),
  ('0123456789036', 'Mild Cheddar', 'North Field Dairy', 'Cheese', 'A mellow cheddar for sandwiches and snacks.', 21)
ON CONFLICT (barcode) DO NOTHING;

ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'shopkeeper' CHECK (role IN ('admin', 'shopkeeper'));
UPDATE users SET role = CASE WHEN is_admin THEN 'admin' ELSE 'shopkeeper' END;

INSERT INTO product_counts (user_id, barcode, quantity)
SELECT users.id, products.barcode, 0
FROM users CROSS JOIN products
ON CONFLICT (user_id, barcode) DO NOTHING;
