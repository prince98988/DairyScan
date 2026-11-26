import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import { neon } from '@neondatabase/serverless';

const [, , usernameArg, passwordArg] = process.argv;
const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(scriptsDir, '..', '.env') });

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not configured');
if (!usernameArg || !passwordArg) throw new Error('Usage: node apps/api/scripts/provision-admin.mjs <username> <password>');

const username = usernameArg.trim().toLowerCase();
const password = passwordArg;
if (!/^[a-z0-9._-]{3,32}$/.test(username)) throw new Error('Username must be 3–32 mobile-name characters: letters, numbers, dots, underscores or hyphens');
if (password.length < 10 || password.length > 200) throw new Error('Password must contain 10–200 characters');

const sql = neon(process.env.DATABASE_URL);
const passwordHash = await bcrypt.hash(password, 12);
const rows = await sql`
  WITH account AS (
    INSERT INTO users (username, password_hash, is_admin, role)
    VALUES (${username}, ${passwordHash}, TRUE, 'admin')
    ON CONFLICT (username)
    DO UPDATE SET password_hash = EXCLUDED.password_hash, is_admin = TRUE, role = 'admin'
    RETURNING id, username, is_admin, role
  ),
  initial_stock AS (
    INSERT INTO product_counts (user_id, barcode, quantity)
    SELECT account.id, products.barcode, 0
    FROM account CROSS JOIN products
    ON CONFLICT (user_id, barcode) DO NOTHING
    RETURNING barcode
  )
  SELECT id, username, is_admin, role FROM account
`;

console.log(`Provisioned admin account ${rows[0].username} with ID ${rows[0].id}.`);
