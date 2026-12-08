import 'dotenv/config';
import { timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import { neon } from '@neondatabase/serverless';
import * as XLSX from 'xlsx';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is missing. Configure it in apps/api/.env locally or in the deployment environment.');
  process.exit(1);
}
const jwtSecret = process.env.JWT_SECRET ?? '';
const adminApiKey = process.env.ADMIN_API_KEY ?? '';
if (jwtSecret.length < 32 || adminApiKey.length < 24) {
  console.error('JWT_SECRET (32+ characters) and ADMIN_API_KEY (24+ characters) must be configured in the server environment.');
  process.exit(1);
}

const sql = neon(databaseUrl);
const app = express();
const port = Number(process.env.PORT ?? 4000);
const allowedOrigins = process.env.CORS_ORIGIN?.split(',').map((origin) => origin.trim()).filter(Boolean);

app.use(cors({ origin: allowedOrigins?.length ? allowedOrigins : true }));
app.use(express.json({ limit: '16kb' }));

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false });
const barcodeWorkbookUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024, files: 1 },
});
type UserRole = 'admin' | 'shopkeeper';

function mapProduct(row: Record<string, unknown>) {
  return {
    productId: String(row.product_id),
    barcode: String(row.barcode),
    name: String(row.name),
    brand: String(row.brand ?? ''),
    category: String(row.category ?? 'Dairy'),
    description: String(row.description ?? ''),
    shelfLifeDays: row.shelf_life_days == null ? null : Number(row.shelf_life_days),
    unitPrice: row.unit_price == null ? null : Number(row.unit_price),
  };
}

function isValidUnitPrice(value: unknown): value is number {
  return typeof value === 'number'
    && Number.isFinite(value)
    && value > 0
    && value <= 99_999_999.99
    && Math.abs(value * 100 - Math.round(value * 100)) < 0.000001;
}

function isValidBillUnitPrice(value: unknown): value is number {
  return typeof value === 'number'
    && Number.isFinite(value)
    && value >= 0
    && value <= 99_999_999.99
    && Math.abs(value * 100 - Math.round(value * 100)) < 0.000001;
}

function isUserRole(value: unknown): value is UserRole {
  return value === 'admin' || value === 'shopkeeper';
}

function isValidAccountId(value: unknown): value is string {
  return typeof value === 'string'
    && /^[1-9]\d{0,18}$/.test(value)
    && BigInt(value) <= 9_223_372_036_854_775_807n;
}

async function createUserAccount(username: string, passwordHash: string, role: UserRole, shopkeeperName = '', shopLocation = '') {
  const isAdmin = role === 'admin';
  return sql`
    INSERT INTO users (username, password_hash, is_admin, role, shopkeeper_name, shop_location)
    VALUES (${username}, ${passwordHash}, ${isAdmin}, ${role}, ${shopkeeperName}, ${shopLocation})
    ON CONFLICT (username) DO NOTHING
    RETURNING id, username, role, shopkeeper_name, shop_location, created_at
  `;
}

function requireAuth(request: Request, response: Response, next: NextFunction) {
  const authorization = request.header('authorization');
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
  try {
    const payload = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
    if (typeof payload === 'string' || typeof payload.sub !== 'string') throw new Error('Invalid token');
    request.userId = payload.sub;
    next();
  } catch {
    response.status(401).json({ error: 'Please sign in to continue.' });
  }
}

function requireShopkeeperAccount(request: Request, response: Response, next: NextFunction) {
  if (!request.userId) {
    response.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }
  sql`SELECT role FROM users WHERE id = ${request.userId}`
    .then((rows) => {
      if (rows[0]?.role !== 'shopkeeper') {
        response.status(403).json({ error: 'Only shopkeepers can add products.' });
        return;
      }
      next();
    })
    .catch(next);
}

function requireAdmin(request: Request, response: Response, next: NextFunction) {
  const supplied = Buffer.from(request.header('x-admin-api-key') ?? '');
  const expected = Buffer.from(adminApiKey);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    response.status(401).json({ error: 'Admin authorization required.' });
    return;
  }
  next();
}

function requireAdminAccount(request: Request, response: Response, next: NextFunction) {
  if (!request.userId) {
    response.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }
  sql`SELECT role FROM users WHERE id = ${request.userId}`
    .then((rows) => {
      if (rows[0]?.role !== 'admin') {
        response.status(403).json({ error: 'Admin access required.' });
        return;
      }
      next();
    })
    .catch(next);
}

const authenticated = requireAuth;
const adminOnly = requireAdmin;
const adminAccount = requireAdminAccount;

app.get('/catalog/barcodes', authenticated, async (_request, response, next) => {
  try {
    const rows = await sql`SELECT barcode, name FROM barcode_catalog ORDER BY name, barcode`;
    response.json({ entries: rows.map((row) => ({ barcode: String(row.barcode), name: String(row.name) })) });
  } catch (error) {
    next(error);
  }
});

app.post('/admin/barcodes', authenticated, adminAccount, async (request, response, next) => {
  try {
    const body = request.body && typeof request.body === 'object' ? request.body as Record<string, unknown> : {};
    const barcode = typeof body.barcode === 'string' ? body.barcode.trim() : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (barcode.length < 4 || barcode.length > 64 || !name || name.length > 160) {
      response.status(400).json({ error: 'Enter a barcode from 4 to 64 characters and a product name up to 160 characters.' });
      return;
    }
    const rows = await sql`
      INSERT INTO barcode_catalog (barcode, name)
      VALUES (${barcode}, ${name})
      ON CONFLICT (barcode) DO UPDATE SET name = EXCLUDED.name, updated_at = NOW()
      RETURNING barcode, name
    `;
    response.json({ entry: { barcode: String(rows[0].barcode), name: String(rows[0].name) } });
  } catch (error) {
    next(error);
  }
});

app.put('/admin/barcodes/:barcode', authenticated, adminAccount, async (request, response, next) => {
  try {
    const routeBarcode = request.params.barcode;
    const currentBarcode = (Array.isArray(routeBarcode) ? routeBarcode[0] : routeBarcode ?? '').trim();
    const body = request.body && typeof request.body === 'object' ? request.body as Record<string, unknown> : {};
    const barcode = typeof body.barcode === 'string' ? body.barcode.trim() : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (currentBarcode.length < 4 || currentBarcode.length > 64 || barcode.length < 4 || barcode.length > 64 || !name || name.length > 160) {
      response.status(400).json({ error: 'Enter a barcode from 4 to 64 characters and a product name up to 160 characters.' });
      return;
    }
    const rows = await sql`
      UPDATE barcode_catalog AS catalog_entry
      SET barcode = ${barcode}, name = ${name}, updated_at = NOW()
      WHERE catalog_entry.barcode = ${currentBarcode}
        AND NOT EXISTS (
          SELECT 1 FROM barcode_catalog AS duplicate
          WHERE duplicate.barcode = ${barcode} AND duplicate.barcode <> ${currentBarcode}
        )
      RETURNING barcode, name
    `;
    if (!rows[0]) {
      const existing = await sql`SELECT barcode FROM barcode_catalog WHERE barcode = ${currentBarcode}`;
      response.status(existing[0] ? 409 : 404).json({ error: existing[0] ? 'That barcode is already in the shared list.' : 'Barcode not found.' });
      return;
    }
    response.json({ entry: { barcode: String(rows[0].barcode), name: String(rows[0].name) } });
  } catch (error) {
    next(error);
  }
});

app.delete('/admin/barcodes/:barcode', authenticated, adminAccount, async (request, response, next) => {
  try {
    const routeBarcode = request.params.barcode;
    const barcode = (Array.isArray(routeBarcode) ? routeBarcode[0] : routeBarcode ?? '').trim();
    const rows = await sql`DELETE FROM barcode_catalog WHERE barcode = ${barcode} RETURNING barcode`;
    if (!rows[0]) {
      response.status(404).json({ error: 'Barcode not found.' });
      return;
    }
    response.json({ barcode: String(rows[0].barcode), deleted: true });
  } catch (error) {
    next(error);
  }
});

app.post('/admin/barcodes/import', authenticated, adminAccount, barcodeWorkbookUpload.single('file'), async (request, response, next) => {
  try {
    const file = request.file;
    if (!file) {
      response.status(400).json({ error: 'The Excel file did not reach the server. Choose the workbook again and retry the upload.' });
      return;
    }
    const isZipWorkbook = file.buffer.length >= 4 && file.buffer[0] === 0x50 && file.buffer[1] === 0x4b;
    const isLegacyXls = file.buffer.length >= 8
      && file.buffer.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
    if (!isZipWorkbook && !isLegacyXls) {
      response.status(400).json({ error: 'This file is not a readable Excel workbook. Choose an .xlsx or .xls file.' });
      return;
    }

    let workbook: XLSX.WorkBook;
    try {
      workbook = XLSX.read(file.buffer, { type: 'buffer', raw: false, cellText: true });
    } catch {
      response.status(400).json({ error: 'The selected file is not a readable Excel workbook.' });
      return;
    }
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet) {
      response.status(400).json({ error: 'The workbook does not contain a worksheet.' });
      return;
    }

    const imported = new Map<string, string>();
    const invalidRows: number[] = [];
    let rowCount = 0;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', raw: false });
    rows.forEach((row, index) => {
      const barcode = String(row[0] ?? '').trim();
      const name = String(row[1] ?? '').trim();
      if (!barcode && !name) return;
      const normalizedBarcode = barcode.toLowerCase().replace(/[^a-z0-9]/g, '');
      const normalizedName = name.toLowerCase().replace(/[^a-z0-9]/g, '');
      const headerRow = index === 0
        && ['barcode', 'barcodenumber', 'barcodeno'].includes(normalizedBarcode)
        && ['name', 'productname'].includes(normalizedName);
      if (headerRow) return;
      rowCount += 1;
      if (barcode.length < 4 || barcode.length > 64 || !name || name.length > 160) {
        if (invalidRows.length < 10) invalidRows.push(index + 1);
        return;
      }
      imported.set(barcode, name);
    });

    if (rowCount > 20000) {
      response.status(400).json({ error: 'Import up to 20,000 barcode rows per workbook.' });
      return;
    }
    if (invalidRows.length > 0) {
      response.status(400).json({ error: `Check rows ${invalidRows.join(', ')}. Each row needs a barcode (4–64 characters) in column A and a name (up to 160 characters) in column B.` });
      return;
    }
    if (imported.size === 0) {
      response.status(400).json({ error: 'The worksheet has no barcode and product name rows to import.' });
      return;
    }

    const records = [...imported].map(([barcode, name]) => ({ barcode, name }));
    await sql`
      INSERT INTO barcode_catalog (barcode, name)
      SELECT barcode, name
      FROM jsonb_to_recordset(${JSON.stringify(records)}::jsonb) AS item(barcode text, name text)
      ON CONFLICT (barcode) DO UPDATE SET name = EXCLUDED.name, updated_at = NOW()
    `;
    response.json({ saved: records.length });
  } catch (error) {
    next(error);
  }
});

app.get('/health', (_request, response) => {
  response.json({ status: 'ok', service: 'dairyscan-api' });
});

app.post('/auth/login', loginLimiter, async (request, response, next) => {
  try {
    const username = typeof request.body.username === 'string' ? request.body.username.trim().toLowerCase() : '';
    const password = typeof request.body.password === 'string' ? request.body.password : '';
    if (!username || !password || password.length > 200) {
      response.status(400).json({ error: 'Enter your username and password.' });
      return;
    }
    const rows = await sql`SELECT id, username, password_hash, role, shopkeeper_name, shop_location FROM users WHERE username = ${username}`;
    const user = rows[0];
    if (!user || !(await bcrypt.compare(password, String(user.password_hash)))) {
      response.status(401).json({ error: 'Incorrect username or password.' });
      return;
    }
    if (!isUserRole(user.role)) throw new Error('User has an invalid role.');
    const token = jwt.sign({}, jwtSecret, { subject: String(user.id), algorithm: 'HS256', expiresIn: '12h' });
    response.json({ token, user: { id: String(user.id), username: String(user.username), role: user.role, isAdmin: user.role === 'admin', shopkeeperName: String(user.shopkeeper_name ?? ''), shopLocation: String(user.shop_location ?? '') } });
  } catch (error) {
    next(error);
  }
});

app.post('/admin/users', adminOnly, async (request, response, next) => {
  try {
    const body = request.body && typeof request.body === 'object' ? request.body as Record<string, unknown> : {};
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const role = body.role ?? 'shopkeeper';
    const shopkeeperName = typeof body.shopkeeperName === 'string' ? body.shopkeeperName.trim() : '';
    const shopLocation = typeof body.shopLocation === 'string' ? body.shopLocation.trim() : '';
    if (!/^[a-z0-9._-]{3,32}$/.test(username)
      || password.length < 10
      || password.length > 200
      || !isUserRole(role)
      || (body.shopkeeperName !== undefined && typeof body.shopkeeperName !== 'string')
      || (body.shopLocation !== undefined && typeof body.shopLocation !== 'string')
      || shopkeeperName.length > 120
      || shopLocation.length > 200) {
      response.status(400).json({ error: 'Provide a valid username, a password of at least 10 characters, and the admin or shopkeeper role.' });
      return;
    }
    const passwordHash = await bcrypt.hash(password, 12);
    const rows = await createUserAccount(username, passwordHash, role, shopkeeperName, shopLocation);
    if (!rows[0]) {
      response.status(409).json({ error: 'That username is already in use.' });
      return;
    }
    response.status(201).json({ user: { id: String(rows[0].id), username: String(rows[0].username), role: String(rows[0].role), shopkeeperName: String(rows[0].shopkeeper_name), shopLocation: String(rows[0].shop_location), createdAt: new Date(String(rows[0].created_at)).toISOString() } });
  } catch (error) {
    next(error);
  }
});

app.post('/admin/accounts', authenticated, adminAccount, async (request, response, next) => {
  try {
    const body = request.body && typeof request.body === 'object' ? request.body as Record<string, unknown> : {};
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const role = body.role;
    const shopkeeperName = typeof body.shopkeeperName === 'string' ? body.shopkeeperName.trim() : '';
    const shopLocation = typeof body.shopLocation === 'string' ? body.shopLocation.trim() : '';
    if (!/^[a-z0-9._-]{3,32}$/.test(username)
      || password.length < 10
      || password.length > 200
      || !isUserRole(role)
      || (body.shopkeeperName !== undefined && typeof body.shopkeeperName !== 'string')
      || (body.shopLocation !== undefined && typeof body.shopLocation !== 'string')
      || shopkeeperName.length > 120
      || shopLocation.length > 200
      || (role === 'shopkeeper' && (!shopkeeperName || !shopLocation))) {
      response.status(400).json({ error: 'Provide a valid username and password, a role, and shopkeeper name and location for shopkeeper accounts.' });
      return;
    }
    const passwordHash = await bcrypt.hash(password, 12);
    const rows = await createUserAccount(username, passwordHash, role, shopkeeperName, shopLocation);
    if (!rows[0]) {
      response.status(409).json({ error: 'That username is already in use.' });
      return;
    }
    response.status(201).json({ user: { id: String(rows[0].id), username: String(rows[0].username), role: String(rows[0].role), shopkeeperName: String(rows[0].shopkeeper_name), shopLocation: String(rows[0].shop_location), createdAt: new Date(String(rows[0].created_at)).toISOString() } });
  } catch (error) {
    next(error);
  }
});

app.get('/admin/accounts', authenticated, adminAccount, async (_request, response, next) => {
  try {
    const rows = await sql`SELECT id, username, role, shopkeeper_name, shop_location, created_at FROM users ORDER BY created_at DESC, id DESC`;
    response.json({
      users: rows.map((row) => ({
        id: String(row.id),
        username: String(row.username),
        role: String(row.role),
        shopkeeperName: String(row.shopkeeper_name ?? ''),
        shopLocation: String(row.shop_location ?? ''),
        createdAt: new Date(String(row.created_at)).toISOString(),
      })),
    });
  } catch (error) {
    next(error);
  }
});

app.put('/admin/accounts/:id', authenticated, adminAccount, async (request, response, next) => {
  try {
    const id = request.params.id;
    const body = request.body && typeof request.body === 'object' ? request.body as Record<string, unknown> : {};
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const role = body.role;
    const shopkeeperName = typeof body.shopkeeperName === 'string' ? body.shopkeeperName.trim() : '';
    const shopLocation = typeof body.shopLocation === 'string' ? body.shopLocation.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!isValidAccountId(id)) {
      response.status(400).json({ error: 'A valid account ID is required.' });
      return;
    }
    if (!/^[a-z0-9._-]{3,32}$/.test(username)
      || !isUserRole(role)
      || (body.shopkeeperName !== undefined && typeof body.shopkeeperName !== 'string')
      || (body.shopLocation !== undefined && typeof body.shopLocation !== 'string')
      || shopkeeperName.length > 120
      || shopLocation.length > 200
      || (body.password !== undefined && typeof body.password !== 'string')
      || (role === 'shopkeeper' && (!shopkeeperName || !shopLocation))
      || (password.length > 0 && (password.length < 10 || password.length > 200))) {
      response.status(400).json({ error: 'Enter a valid username, role, shopkeeper name and location. A new password must be at least 10 characters.' });
      return;
    }
    if (request.userId === id && role !== 'admin') {
      response.status(400).json({ error: 'You cannot change your own account to shopkeeper.' });
      return;
    }
    const existing = await sql`SELECT id FROM users WHERE id = ${id}`;
    if (!existing[0]) {
      response.status(404).json({ error: 'Account not found.' });
      return;
    }
    const duplicate = await sql`SELECT id FROM users WHERE username = ${username} AND id <> ${id}`;
    if (duplicate[0]) {
      response.status(409).json({ error: 'That username is already in use.' });
      return;
    }
    const passwordHash = password ? await bcrypt.hash(password, 12) : null;
    const results = await sql.transaction((transaction) => [
      transaction`SELECT pg_advisory_xact_lock(734921)`,
      transaction`
        UPDATE users
        SET username = ${username},
            role = ${role},
            is_admin = ${role === 'admin'},
            shopkeeper_name = ${shopkeeperName},
            shop_location = ${shopLocation},
            password_hash = CASE WHEN ${passwordHash} IS NULL THEN password_hash ELSE ${passwordHash} END
        WHERE id = ${id}
          AND (users.role <> 'admin' OR ${role} = 'admin' OR (SELECT COUNT(*) FROM users WHERE role = 'admin') > 1)
        RETURNING id, username, role, shopkeeper_name, shop_location, created_at
      `,
    ]);
    const rows = results[1];
    if (!rows[0]) {
      response.status(409).json({ error: 'The last admin account cannot be changed to a shopkeeper.' });
      return;
    }
    const user = rows[0];
    response.json({ user: { id: String(user.id), username: String(user.username), role: String(user.role), shopkeeperName: String(user.shopkeeper_name), shopLocation: String(user.shop_location), createdAt: new Date(String(user.created_at)).toISOString() } });
  } catch (error) {
    next(error);
  }
});

app.delete('/admin/accounts/:id', authenticated, adminAccount, async (request, response, next) => {
  try {
    const id = request.params.id;
    if (!isValidAccountId(id)) {
      response.status(400).json({ error: 'A valid account ID is required.' });
      return;
    }
    if (request.userId === id) {
      response.status(400).json({ error: 'You cannot delete the account you are currently using.' });
      return;
    }
    const results = await sql.transaction((transaction) => [
      transaction`SELECT pg_advisory_xact_lock(734921)`,
      transaction`
        DELETE FROM users
        WHERE id = ${id}
          AND (role <> 'admin' OR (SELECT COUNT(*) FROM users WHERE role = 'admin') > 1)
        RETURNING id
      `,
    ]);
    if (!results[1][0]) {
      const existing = await sql`SELECT role FROM users WHERE id = ${id}`;
      if (!existing[0]) {
        response.status(404).json({ error: 'Account not found.' });
        return;
      }
      response.status(409).json({ error: 'The last admin account cannot be deleted.' });
      return;
    }
    response.json({ id, deleted: true });
  } catch (error) {
    next(error);
  }
});

app.post('/products', authenticated, requireShopkeeperAccount, async (request, response, next) => {
  try {
    const body = request.body && typeof request.body === 'object' ? request.body as Record<string, unknown> : {};
    const { barcode, name, brand = '', category = 'Dairy', description = '', shelfLifeDays = null, unitPrice, quantity = 1 } = body;
    if (typeof barcode !== 'string' || barcode.trim().length < 4 || barcode.trim().length > 64
      || typeof name !== 'string' || !name.trim() || name.length > 160
      || typeof brand !== 'string' || brand.length > 120
      || typeof category !== 'string' || !category.trim() || category.length > 80
      || typeof description !== 'string' || description.length > 500
      || (shelfLifeDays !== null && (!Number.isInteger(shelfLifeDays) || Number(shelfLifeDays) < 1))
      || !Number.isInteger(quantity) || Number(quantity) < 1 || Number(quantity) > 100000
      || !isValidUnitPrice(unitPrice)) {
      response.status(400).json({ error: 'Valid product details are required.' });
      return;
    }
    const rows = await sql`
      WITH new_product AS (
        INSERT INTO products
          (user_id, barcode, name, brand, category, description, shelf_life_days, unit_price, quantity)
        VALUES
          (${request.userId}, ${barcode.trim()}, ${name.trim()}, ${brand.trim()}, ${category.trim()}, ${description.trim()}, ${shelfLifeDays}, ${unitPrice}, ${Number(quantity)})
        ON CONFLICT (user_id, barcode) DO NOTHING
        RETURNING product_id, user_id, barcode, name, brand, category, description, shelf_life_days, unit_price, quantity
      ),
      logged AS (
        INSERT INTO scans (user_id, barcode)
        SELECT user_id, barcode FROM new_product
        RETURNING id
      )
      SELECT product_id, barcode, name, brand, category, description, shelf_life_days, unit_price, quantity
      FROM new_product
    `;
    if (!rows[0]) {
      response.status(409).json({ error: 'You already have a product with that barcode.' });
      return;
    }
    response.status(201).json({
      product: mapProduct(rows[0] as Record<string, unknown>),
      quantity: Number(rows[0].quantity),
    });
  } catch (error) {
    next(error);
  }
});

app.get('/products', authenticated, async (request, response, next) => {
  try {
    const query = typeof request.query.q === 'string' ? request.query.q.trim().slice(0, 100) : '';
    const rows = query
      ? await sql`SELECT product_id, barcode, name, brand, category, description, shelf_life_days, unit_price FROM products WHERE user_id = ${request.userId} AND (name ILIKE ${`%${query}%`} OR brand ILIKE ${`%${query}%`} OR category ILIKE ${`%${query}%`}) ORDER BY name LIMIT 50`
      : await sql`SELECT product_id, barcode, name, brand, category, description, shelf_life_days, unit_price FROM products WHERE user_id = ${request.userId} ORDER BY name LIMIT 50`;
    response.json({ products: rows.map((row) => mapProduct(row as Record<string, unknown>)) });
  } catch (error) {
    next(error);
  }
});

app.get('/products/:barcode', authenticated, async (request, response, next) => {
  try {
    const rows = await sql`SELECT product_id, barcode, name, brand, category, description, shelf_life_days, unit_price FROM products WHERE user_id = ${request.userId} AND barcode = ${request.params.barcode}`;
    if (!rows[0]) {
      response.status(404).json({ error: 'Product not found' });
      return;
    }
    response.json({ product: mapProduct(rows[0] as Record<string, unknown>) });
  } catch (error) {
    next(error);
  }
});

app.post('/checkout', authenticated, async (request, response, next) => {
  try {
    const submittedItems = request.body && typeof request.body === 'object' && Array.isArray(request.body.items)
      ? request.body.items as unknown[]
      : null;
    if (!submittedItems || submittedItems.length < 1 || submittedItems.length > 100) {
      response.status(400).json({ error: 'Add between 1 and 100 products to the bill.' });
      return;
    }

    const quantities = new Map<string, { barcode: string; quantity: number; unitPrice: number | null }>();
    for (const item of submittedItems) {
      if (!item || typeof item !== 'object') {
        response.status(400).json({ error: 'Each bill item needs a barcode and quantity.' });
        return;
      }
      const { barcode, quantity, unitPrice } = item as Record<string, unknown>;
      if (typeof barcode !== 'string' || barcode.trim().length < 4 || barcode.trim().length > 64 || !Number.isInteger(quantity) || Number(quantity) < 1 || Number(quantity) > 100000) {
        response.status(400).json({ error: 'Enter a valid barcode and quantity (1–100000).' });
        return;
      }
      if (unitPrice !== undefined && !isValidBillUnitPrice(unitPrice)) {
        response.status(400).json({ error: 'Enter a valid bill unit price in INR (0–99999999.99).' });
        return;
      }
      const normalizedBarcode = barcode.trim();
      const requestedPrice = unitPrice === undefined ? null : unitPrice;
      const existing = quantities.get(normalizedBarcode);
      if (existing && existing.unitPrice !== requestedPrice) {
        response.status(400).json({ error: 'Use one unit price for each product in a bill.' });
        return;
      }
      const combinedQuantity = (existing?.quantity ?? 0) + Number(quantity);
      if (combinedQuantity > 100000) {
        response.status(400).json({ error: 'A bill item quantity cannot exceed 100000.' });
        return;
      }
      quantities.set(normalizedBarcode, { barcode: normalizedBarcode, quantity: combinedQuantity, unitPrice: requestedPrice });
    }

    const items = [...quantities.values()].map(({ barcode, quantity, unitPrice }) => ({
      barcode,
      quantity,
      unit_price: unitPrice,
    }));
    const barcodes = items.map((item) => item.barcode);
    const results = await sql.transaction((transaction) => [
      transaction`SELECT barcode FROM products WHERE user_id = ${request.userId} AND barcode = ANY(${barcodes}::text[]) ORDER BY barcode FOR UPDATE`,
      transaction`
        WITH requested AS MATERIALIZED (
          SELECT barcode, quantity, unit_price
          FROM jsonb_to_recordset(${JSON.stringify(items)}::jsonb) AS item(barcode text, quantity integer, unit_price numeric)
        ),
        item_status AS MATERIALIZED (
          SELECT
            requested.barcode,
            requested.quantity AS requested_quantity,
            products.product_id IS NOT NULL AS product_exists,
            products.name,
            products.brand,
            COALESCE(requested.unit_price, products.unit_price) AS unit_price,
            COALESCE(products.quantity, 0) AS available_quantity
          FROM requested
          LEFT JOIN products
            ON products.user_id = ${request.userId}
            AND products.barcode = requested.barcode
        ),
        totals AS (
          SELECT
            COUNT(*) FILTER (WHERE product_exists) AS product_count,
            COUNT(*) FILTER (WHERE unit_price IS NOT NULL) AS priced_count,
            COALESCE(BOOL_AND(product_exists AND available_quantity >= requested_quantity), FALSE) AS has_stock
          FROM item_status
        ),
        updated AS (
          UPDATE products
          SET quantity = products.quantity - requested.quantity, updated_at = NOW()
          FROM requested CROSS JOIN totals
          WHERE products.user_id = ${request.userId}
            AND products.barcode = requested.barcode
            AND totals.product_count = (SELECT COUNT(*) FROM requested)
            AND totals.priced_count = (SELECT COUNT(*) FROM requested)
            AND totals.has_stock
          RETURNING products.barcode, products.quantity
        ),
        saved_sale AS (
          INSERT INTO sales (user_id, total)
          SELECT
            ${request.userId},
            SUM(item_status.unit_price * item_status.requested_quantity)
          FROM item_status
          JOIN updated ON updated.barcode = item_status.barcode
          HAVING COUNT(*) = (SELECT COUNT(*) FROM requested)
          RETURNING id, generated_at
        ),
        saved_sale_items AS (
          INSERT INTO sale_items (sale_id, barcode, product_name, quantity, unit_price, line_total)
          SELECT
            saved_sale.id,
            item_status.barcode,
            item_status.name,
            item_status.requested_quantity,
            item_status.unit_price,
            item_status.unit_price * item_status.requested_quantity
          FROM saved_sale
          CROSS JOIN item_status
          JOIN updated ON updated.barcode = item_status.barcode
          RETURNING sale_id
        ),
        logged AS (
          INSERT INTO scans (user_id, barcode)
          SELECT ${request.userId}, barcode FROM updated
          RETURNING id
        )
        SELECT
          totals.product_count = (SELECT COUNT(*) FROM requested) AS "allProductsExist",
          totals.priced_count = (SELECT COUNT(*) FROM requested) AS "allProductsPriced",
          totals.has_stock AS "hasStock",
          COALESCE((
            SELECT json_agg(json_build_object(
              'barcode', item_status.barcode,
              'name', item_status.name,
              'brand', item_status.brand,
              'quantity', item_status.requested_quantity,
              'unitPrice', item_status.unit_price,
              'lineTotal', item_status.unit_price * item_status.requested_quantity,
              'remainingQuantity', updated.quantity
            ) ORDER BY item_status.name)
            FROM item_status
            JOIN updated ON updated.barcode = item_status.barcode
          ), '[]'::json) AS items,
          COALESCE((
            SELECT SUM(item_status.unit_price * item_status.requested_quantity)
            FROM item_status
            JOIN updated ON updated.barcode = item_status.barcode
          ), 0) AS total,
          COALESCE((
            SELECT json_agg(json_build_object(
              'barcode', barcode,
              'availableQuantity', available_quantity
            ) ORDER BY barcode)
            FROM item_status
          ), '[]'::json) AS availability,
          (SELECT generated_at FROM saved_sale) AS "generatedAt",
          (SELECT COUNT(*) FROM saved_sale_items) AS "savedSaleItemCount"
        FROM totals
      `,
    ]);

    const checkout = results[1][0] as Record<string, unknown> | undefined;
    if (!checkout?.allProductsExist) {
      response.status(404).json({ error: 'A product in this bill is no longer in the catalog.' });
      return;
    }
    if (!checkout.allProductsPriced) {
      response.status(409).json({ error: 'Set an INR unit price for every item before generating the bill.' });
      return;
    }
    if (!checkout.hasStock) {
      response.status(409).json({ error: 'Not enough stock to complete the bill.', availability: checkout.availability });
      return;
    }

    const billItems = (checkout.items as Array<Record<string, unknown>>).map((item) => ({
      barcode: String(item.barcode),
      name: String(item.name),
      brand: String(item.brand ?? ''),
      quantity: Number(item.quantity),
      unitPrice: Number(item.unitPrice),
      lineTotal: Number(item.lineTotal),
      remainingQuantity: Number(item.remainingQuantity),
    }));
    response.json({
      bill: {
        generatedAt: new Date(String(checkout.generatedAt)).toISOString(),
        currency: 'INR',
        items: billItems,
        total: Number(checkout.total),
      },
    });
  } catch (error) {
    next(error);
  }
});

app.get('/analytics', authenticated, async (request, response, next) => {
  try {
    const period = request.query.period ?? 'today';
    if (typeof period !== 'string' || !['today', '7d', '30d', 'all'].includes(period)) {
      response.status(400).json({ error: 'Choose a valid analytics period: today, 7d, 30d, or all.' });
      return;
    }
    const accountRows = await sql`SELECT role FROM users WHERE id = ${request.userId}`;
    if (!accountRows[0] || !isUserRole(accountRows[0].role)) {
      response.status(401).json({ error: 'Please sign in to continue.' });
      return;
    }
    const isAdmin = accountRows[0].role === 'admin';
    const lowStockThreshold = 5;
    const rows = await sql`
      WITH filtered_sales AS MATERIALIZED (
        SELECT id, total
        FROM sales
        WHERE (${isAdmin} OR user_id = ${request.userId})
          AND generated_at >= CASE
            WHEN ${period} = 'today' THEN date_trunc('day', NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'
            WHEN ${period} = '7d' THEN NOW() - INTERVAL '7 days'
            WHEN ${period} = '30d' THEN NOW() - INTERVAL '30 days'
            ELSE '-infinity'::timestamptz
          END
      ),
      sales_summary AS (
        SELECT COUNT(*) AS sales_count, COALESCE(SUM(total), 0) AS revenue
        FROM filtered_sales
      ),
      units_summary AS (
        SELECT COALESCE(SUM(sale_items.quantity), 0) AS units_sold
        FROM sale_items
        JOIN filtered_sales ON filtered_sales.id = sale_items.sale_id
      ),
      top_products AS (
        SELECT
          sale_items.barcode,
          MAX(sale_items.product_name) AS product_name,
          SUM(sale_items.quantity) AS units_sold,
          SUM(sale_items.line_total) AS revenue
        FROM sale_items
        JOIN filtered_sales ON filtered_sales.id = sale_items.sale_id
        GROUP BY sale_items.barcode
        ORDER BY units_sold DESC, revenue DESC, product_name
        LIMIT 5
      ),
      stock_by_product AS (
        SELECT
          products.barcode,
          products.name,
          SUM(products.quantity) AS quantity
        FROM products
        WHERE (${isAdmin} OR products.user_id = ${request.userId})
        GROUP BY products.barcode, products.name
      ),
      stock_summary AS (
        SELECT
          COALESCE(SUM(quantity), 0) AS current_stock_units,
          COUNT(*) FILTER (WHERE quantity <= ${lowStockThreshold}) AS low_stock_count
        FROM stock_by_product
      ),
      low_stock_products AS (
        SELECT name, quantity
        FROM stock_by_product
        WHERE quantity <= ${lowStockThreshold}
        ORDER BY quantity, name
        LIMIT 10
      )
      SELECT
        sales_summary.sales_count,
        sales_summary.revenue,
        units_summary.units_sold,
        stock_summary.current_stock_units,
        stock_summary.low_stock_count,
        COALESCE((
          SELECT json_agg(json_build_object(
            'name', product_name,
            'unitsSold', units_sold,
            'revenue', revenue
          ) ORDER BY units_sold DESC, revenue DESC, product_name)
          FROM top_products
        ), '[]'::json) AS top_products,
        COALESCE((
          SELECT json_agg(json_build_object('name', name, 'quantity', quantity) ORDER BY quantity, name)
          FROM low_stock_products
        ), '[]'::json) AS low_stock_products
      FROM sales_summary
      CROSS JOIN units_summary
      CROSS JOIN stock_summary
    `;
    const result = rows[0];
    if (!result) throw new Error('Analytics query returned no result.');
    response.json({
      period,
      scope: isAdmin ? 'all' : 'own',
      salesCount: Number(result.sales_count),
      revenue: Number(result.revenue),
      unitsSold: Number(result.units_sold),
      currentStockUnits: Number(result.current_stock_units),
      lowStockCount: Number(result.low_stock_count),
      lowStockThreshold,
      topProducts: (result.top_products as Array<Record<string, unknown>>).map((product) => ({
        name: String(product.name),
        unitsSold: Number(product.unitsSold),
        revenue: Number(product.revenue),
      })),
      lowStockProducts: (result.low_stock_products as Array<Record<string, unknown>>).map((product) => ({
        name: String(product.name),
        quantity: Number(product.quantity),
      })),
    });
  } catch (error) {
    next(error);
  }
});

app.get('/inventory', authenticated, async (request, response, next) => {
  try {
    const rows = await sql`SELECT product_id, barcode, name, brand, category, description, shelf_life_days, unit_price, quantity, updated_at FROM products WHERE user_id = ${request.userId} AND quantity > 0 ORDER BY name`;
    response.json({ products: rows.map((row) => ({ ...mapProduct(row as Record<string, unknown>), quantity: Number(row.quantity), updatedAt: new Date(String(row.updated_at)).toISOString() })) });
  } catch (error) {
    next(error);
  }
});

app.post('/inventory/:barcode/add', authenticated, async (request, response, next) => {
  try {
    const barcode = request.params.barcode;
    const increment = request.body.quantity ?? 1;
    if (barcode.length < 4 || barcode.length > 64 || !Number.isInteger(increment) || Number(increment) < 1 || Number(increment) > 1000) {
      response.status(400).json({ error: 'Enter a valid barcode and quantity (1–1000).' });
      return;
    }
    const rows = await sql`UPDATE products SET quantity = quantity + ${Number(increment)}, updated_at = NOW() WHERE user_id = ${request.userId} AND barcode = ${barcode} RETURNING product_id, barcode, name, brand, category, description, shelf_life_days, unit_price, quantity`;
    if (!rows[0]) {
      response.status(404).json({ error: 'Product not found in your inventory.' });
      return;
    }
    await sql`INSERT INTO scans (user_id, barcode) VALUES (${request.userId}, ${barcode})`;
    response.status(200).json({ product: mapProduct(rows[0] as Record<string, unknown>), quantity: Number(rows[0].quantity) });
  } catch (error) {
    next(error);
  }
});

app.put('/inventory/:barcode', authenticated, async (request, response, next) => {
  try {
    const barcode = request.params.barcode;
    const quantity = request.body.quantity;
    if (barcode.length < 4 || barcode.length > 64 || !Number.isInteger(quantity) || Number(quantity) < 0 || Number(quantity) > 100000) {
      response.status(400).json({ error: 'Enter a quantity from 0 to 100000.' });
      return;
    }
    const rows = await sql`UPDATE products SET quantity = ${Number(quantity)}, updated_at = NOW() WHERE user_id = ${request.userId} AND barcode = ${barcode} RETURNING quantity`;
    if (!rows[0]) {
      response.status(404).json({ error: 'Product not found in your inventory.' });
      return;
    }
    response.json({ barcode, quantity: Number(rows[0].quantity) });
  } catch (error) {
    next(error);
  }
});

app.get('/scans', authenticated, async (request, response, next) => {
  try {
    const rows = await sql`SELECT s.id, s.barcode, s.scanned_at, p.product_id, p.name, p.brand, p.category, p.description, p.shelf_life_days, p.unit_price FROM scans s LEFT JOIN products p ON p.user_id = s.user_id AND p.barcode = s.barcode WHERE s.user_id = ${request.userId} ORDER BY s.scanned_at DESC LIMIT 100`;
    response.json({ scans: rows.map((row) => ({ id: Number(row.id), barcode: String(row.barcode), scannedAt: new Date(String(row.scanned_at)).toISOString(), product: row.name == null ? null : mapProduct(row as Record<string, unknown>) })) });
  } catch (error) {
    next(error);
  }
});

app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
  if (error instanceof multer.MulterError) {
    const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    response.status(status).json({ error: status === 413 ? 'Excel workbooks must be 4 MB or smaller.' : 'Upload one Excel workbook at a time.' });
    return;
  }
  if (error instanceof SyntaxError && 'body' in error) {
    console.error('API request failed: malformed JSON request body.');
    response.status(400).json({ error: 'Invalid JSON request body.' });
    return;
  }
  console.error('API request failed:', error instanceof Error ? error.message : 'Unknown error');
  response.status(500).json({ error: 'The server could not complete the request.' });
});

export default app;

if (process.env.VERCEL !== '1') {
  app.listen(port, '0.0.0.0', () => {
    console.log(`DairyScan API listening on http://localhost:${port}`);
  });
}
