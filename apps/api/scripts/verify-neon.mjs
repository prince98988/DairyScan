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
    to_regclass('public.product_counts') AS counts_table,
    to_regclass('public.sales') AS sales_table,
    to_regclass('public.sale_items') AS sale_items_table,
    (SELECT count(*) FROM products) AS product_count
`;

console.log(JSON.stringify(rows[0], null, 2));
