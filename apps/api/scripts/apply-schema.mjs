import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { neon } from '@neondatabase/serverless';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const apiDir = path.join(scriptsDir, '..');
dotenv.config({ path: path.join(apiDir, '.env') });

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is not configured');
}

const sql = neon(process.env.DATABASE_URL);
const schemaPath = path.join(apiDir, 'database', 'schema.sql');
const schema = fs.readFileSync(schemaPath, 'utf8').replace(/--[^\n]*\n/g, '\n');

const schemaState = await sql`
  SELECT
    to_regclass('public.products') IS NOT NULL AS products_exist,
    to_regclass('public.users') IS NOT NULL AS users_exist,
    to_regclass('public.product_counts') IS NOT NULL AS counts_exist,
    to_regclass('public.scans') IS NOT NULL AS scans_exist,
    EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'user_id'
    ) AS products_are_user_scoped
`;

if (schemaState[0].products_exist && !schemaState[0].products_are_user_scoped) {
  if (!schemaState[0].users_exist) {
    throw new Error('Cannot migrate products: the existing users table is missing.');
  }

  await sql.transaction((transaction) => {
    const insertProducts = schemaState[0].counts_exist && schemaState[0].scans_exist
      ? transaction`
          INSERT INTO products_shopkeeper_migration
            (user_id, barcode, name, brand, category, description, shelf_life_days, unit_price, quantity, created_at, updated_at)
          SELECT
            u.id, p.barcode, p.name, p.brand, p.category, p.description, p.shelf_life_days, p.unit_price,
            COALESCE(pc.quantity, 0), p.created_at, COALESCE(pc.updated_at, p.created_at)
          FROM users u
          CROSS JOIN products p
          LEFT JOIN product_counts pc ON pc.user_id = u.id AND pc.barcode = p.barcode
          WHERE u.role = 'shopkeeper'
            AND (COALESCE(pc.quantity, 0) > 0 OR EXISTS (
              SELECT 1 FROM scans s WHERE s.user_id = u.id AND s.barcode = p.barcode
            ))
        `
      : schemaState[0].counts_exist
        ? transaction`
            INSERT INTO products_shopkeeper_migration
              (user_id, barcode, name, brand, category, description, shelf_life_days, unit_price, quantity, created_at, updated_at)
            SELECT
              u.id, p.barcode, p.name, p.brand, p.category, p.description, p.shelf_life_days, p.unit_price,
              COALESCE(pc.quantity, 0), p.created_at, COALESCE(pc.updated_at, p.created_at)
            FROM users u
            CROSS JOIN products p
            LEFT JOIN product_counts pc ON pc.user_id = u.id AND pc.barcode = p.barcode
            WHERE u.role = 'shopkeeper' AND COALESCE(pc.quantity, 0) > 0
          `
        : schemaState[0].scans_exist
          ? transaction`
              INSERT INTO products_shopkeeper_migration
                (user_id, barcode, name, brand, category, description, shelf_life_days, unit_price, quantity, created_at, updated_at)
              SELECT
                u.id, p.barcode, p.name, p.brand, p.category, p.description, p.shelf_life_days, p.unit_price,
                0, p.created_at, p.created_at
              FROM users u
              CROSS JOIN products p
              WHERE u.role = 'shopkeeper'
                AND EXISTS (SELECT 1 FROM scans s WHERE s.user_id = u.id AND s.barcode = p.barcode)
            `
          : transaction`
              INSERT INTO products_shopkeeper_migration
                (user_id, barcode, name, brand, category, description, shelf_life_days, unit_price, quantity, created_at, updated_at)
              SELECT
                u.id, p.barcode, p.name, p.brand, p.category, p.description, p.shelf_life_days, p.unit_price,
                0, p.created_at, p.created_at
              FROM users u CROSS JOIN products p
              WHERE FALSE
            `;

    const statements = [
      transaction`DROP TABLE IF EXISTS products_shopkeeper_migration`,
      transaction`
        CREATE TABLE products_shopkeeper_migration (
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
        )
      `,
      insertProducts,
    ];
    if (schemaState[0].counts_exist) statements.push(transaction`DROP TABLE product_counts`);
    statements.push(
      transaction`DROP TABLE products`,
      transaction`ALTER TABLE products_shopkeeper_migration RENAME TO products`,
    );
    return statements;
  });
  console.log('Migrated existing stock rows to shopkeeper-owned products.');
}

const statements = schema
  .replace(/\r/g, '')
  .split(';')
  .map((statement) => statement.trim())
  .filter(Boolean);

for (const statement of statements) {
  await sql.query(statement);
}

console.log(`Applied ${statements.length} DairyScan schema statements to Neon.`);
