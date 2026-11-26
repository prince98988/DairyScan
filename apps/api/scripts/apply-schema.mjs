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

const statements = schema
  .replace(/\r/g, '')
  .split(';')
  .map((statement) => statement.trim())
  .filter(Boolean);

for (const statement of statements) {
  await sql.query(statement);
}

console.log(`Applied ${statements.length} DairyScan schema statements to Neon.`);
