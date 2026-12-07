import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { neon } from '@neondatabase/serverless';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(scriptsDir, '..', '.env') });

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not configured');

const sql = neon(process.env.DATABASE_URL);
const rows = await sql`
  SELECT
    to_regclass('public.users') AS users_table,
    to_regclass('public.products') AS products_table,
    to_regclass('public.barcode_catalog') AS barcode_catalog_table,
    to_regclass('public.sales') AS sales_table,
    to_regclass('public.sale_items') AS sale_items_table,
    EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'product_id'
    ) AS has_product_id,
    EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'user_id'
    ) AS has_user_id,
    EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'products' AND column_name = 'quantity'
    ) AS has_quantity,
    (SELECT count(*) FROM products) AS product_count
`;

const result = rows[0];
if (!result.users_table || !result.products_table || !result.sales_table || !result.sale_items_table
  || !result.barcode_catalog_table || !result.has_product_id || !result.has_user_id || !result.has_quantity) {
  throw new Error('Required DairyScan tables or shopkeeper-owned product columns are missing. Apply the schema first.');
}

console.log(JSON.stringify(result, null, 2));
