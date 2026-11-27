# AGENTS.md

## Project summary

DairyScan is a cross-platform Expo / React Native TypeScript mobile app for Android and iOS. It provides username/password login, camera or manual barcode entry, an authenticated personal dairy inventory, quantity controls, product details, and scan history. It uses an Express + TypeScript REST API and Neon PostgreSQL. The mobile app must never connect directly to Neon or contain server credentials.

## Current architecture

- `apps/mobile`: Expo Router, React Native, and TypeScript mobile client.
- `apps/api`: Express 5, TypeScript, Neon Serverless PostgreSQL, bcrypt password hashing, JWT authentication, and rate limiting.
- `apps/api/database/schema.sql`: PostgreSQL schema and sample catalog.
- `apps/api/scripts/apply-schema.mjs`: applies the schema one statement at a time.
- `apps/api/scripts/verify-neon.mjs`: verifies required tables and the seed product count.
- `apps/api/.env`: local server secrets and Neon connection. It must remain private and uncommitted.
- `apps/mobile/.env`: public API URL only. It must never contain Neon credentials or admin secrets.
- `package.json`: npm workspaces and root commands.

## Requirements

- Node.js 20 or newer and npm.
- A Neon PostgreSQL database.
- Expo Go or an Android/iOS development environment.
- Android and iOS support through Expo.
- Server API available on the phone's network.
- HTTPS for public deployments.
- Neon database credentials, JWT signing secret, and admin API key must remain server-side.

## Implemented features

### Authentication and administration

- No public sign-up.
- Admin creates accounts in the Admin tab or through protected admin endpoints; there is no public sign-up.
- Accounts have either the `admin` or `shopkeeper` role. Admins set passwords, which are hashed with bcrypt before storage.
- Shopkeeper accounts store a shopkeeper name and shop location; admins can list, edit, reset passwords, and delete accounts.
- Account deletion also removes that user's inventory and scan history; the active and last admin accounts cannot be deleted or demoted.
- Shopkeepers can scan products and update only their own stock quantities. They cannot manage catalog entries or accounts.
- Usernames contain 3–32 lowercase letters, numbers, dots, underscores, or hyphens.
- Passwords must contain at least 10 characters and are hashed with bcrypt at cost 12.
- Login accepts username and password and returns a 12-hour HS256 JWT.
- Login attempts are rate limited.
- Bearer tokens are stored with Expo SecureStore.
- The app redirects signed-out users to `/login` and signed-in users away from login.

### Mobile inventory

- Inventory tab displays only the signed-in user's quantities.
- Users can enter a barcode manually.
- Users can open the camera and scan supported barcodes, including EAN-8, EAN-13, UPC-A, UPC-E, and Code 128.
- Camera permission is requested and handled in the scanner screen.
- A successful unknown-catalog lookup does not add quantity; the admin must add the barcode to the catalog first.
- Manual barcode stock additions accept a quantity and record a scan.
- Camera scans stage items and requested quantities in a bill; stock is checked and deducted only when the bill is generated.
- Shopkeepers can set a per-bill INR unit price for each item; price overrides do not modify the catalog.
- Completed checkouts record bill totals and item quantities/prices for sales analytics.
- Admins can view analytics across accounts; shopkeepers can view only their own sales and stock analytics.
- Analytics defaults to today, with 7-day, 30-day, and all-time sales periods; low stock means 5 or fewer units.
- Plus/minus controls update the user's quantity.
- Every user has one `product_counts` row per catalog product; new rows start at quantity zero.
- Setting quantity to zero retains the zero-quantity row, which is hidden from the inventory list.
- Inventory and barcode search are local UI filtering over the user's inventory.
- Sign-out deletes the secure token.

### Product catalog

- Admin can add products with `POST /admin/products` using `x-admin-api-key`.
- Products contain barcode, name, INR unit price, brand, category, description, and optional shelf-life guidance.
- The mobile app shows product details.
- The SQL seed contains three fictional sample products and is not a source of verified real-world product data.

### Scan history

- Each successful inventory add inserts a user-scoped scan row.
- A successful bill checkout records its product scans in the authenticated user's history.
- The history tab reads the last 100 scans for the authenticated user.
- Scan history does not rely on a client-supplied device ID for normal authenticated use.

### Admin catalog management

- The requested admin account has username `9265533619` and is marked as `is_admin` in Neon.
- Admin sign-in receives `isAdmin: true` and the mobile app shows an Admin tab.
- Admins can add, update, and delete catalog products from the mobile Admin screen.
- Admins can create accounts with the `admin` or `shopkeeper` role from the user-management screen.
- Admins can list, edit, and delete accounts; shopkeeper name and location are editable account fields.
- Product management routes require both a valid bearer JWT and a database-backed admin account.

## Database schema

Neon PostgreSQL tables:

- `users`: account ID, lowercase unique username, bcrypt password hash, role, shopkeeper name, shop location, creation time.
- `products`: barcode primary key, name, INR unit price, brand, category, description, shelf-life days, creation time.
- `product_counts`: composite key of `user_id` and `barcode`, non-negative quantity (zero by default), and update time.
- `scans`: scan ID, authenticated user ID, legacy optional device ID, barcode, and scan time.
- `sales`: completed bill ID, authenticated seller ID, generation time, and bill total.
- `sale_items`: bill item snapshot with product name, quantity, unit price, and line total.

Key relationships:

- `product_counts.user_id` references `users.id` with cascade deletion.
- `product_counts.barcode` references `products.barcode` with cascade deletion.
- `scans.user_id` references `users.id` with cascade deletion.
- `sales.user_id` references `users.id` with cascade deletion.
- `sale_items.sale_id` references `sales.id` with cascade deletion.

Quantities must remain non-negative. Zero-quantity stock rows are retained and excluded from inventory queries.

## API routes

Public:

- `GET /health`: service health status.
- `POST /auth/login`: username/password login; no public sign-up.

Admin API key:

- `POST /admin/users`: provision a user.

Authenticated admin account:

- `POST /admin/accounts`: create a role-bearing account.
- `GET /admin/accounts`: list accounts.
- `PUT /admin/accounts/:id`: edit account details and optionally reset its password.
- `DELETE /admin/accounts/:id`: delete an account and dependent inventory/history.
- `POST /admin/products`: add a product catalog entry.

Authenticated with bearer JWT:

- `GET /products?q=<search>`: search catalog products.
- `GET /products/:barcode`: get one product.
- `GET /inventory`: get the signed-in user's inventory.
- `POST /inventory/:barcode/add`: add quantity and record a scan.
- `PUT /inventory/:barcode`: set quantity; zero is retained as a stock row and excluded from the inventory list.
- `POST /checkout`: atomically validate stock and bill prices, deduct the requested quantities, record scans, and return bill line items and totals. Optional unit-price overrides are bill-only.
- `GET /analytics?period=today|7d|30d|all`: sales and stock analytics scoped to the signed-in shopkeeper, or all accounts for admins.
- `GET /scans`: get the signed-in user's scan history.

Authenticated admin product management:

- `POST /admin/products`: add a product catalog entry.
- `PUT /admin/products/:barcode`: update an existing catalog entry.
- `DELETE /admin/products/:barcode`: delete a catalog entry and dependent inventory/scan references.

The authenticated user ID must come from verified JWT `sub`, never from a request body or query parameter. Admin API keys must not appear in mobile code or public environment variables.

## Mobile structure

- `apps/mobile/app/_layout.tsx`: auth provider and signed-in route guard.
- `apps/mobile/app/login.tsx`: username/password login.
- `apps/mobile/app/(tabs)/index.tsx`: personal inventory, manual barcode entry, quantity controls, and inventory search.
- `apps/mobile/app/(tabs)/history.tsx`: authenticated scan history.
- `apps/mobile/app/(tabs)/analytics.tsx`: role-scoped sales and inventory analytics.
- `apps/mobile/app/(tabs)/users.tsx`: admin-only account creation and user list, editing, and deletion.
- `apps/mobile/app/scanner.tsx`: camera permissions and barcode scanning.
- `apps/mobile/app/bill.tsx`: formatted checkout receipt with print and PDF-sharing actions.
- `apps/mobile/app/product/[barcode].tsx`: product detail view.
- `apps/mobile/lib/api.ts`: API URL, bearer-token requests, and inventory/catalog types.
- `apps/mobile/lib/auth.tsx`: secure-token auth context and route state.

## Environment variables

API server:

- `DATABASE_URL`: Neon PostgreSQL connection string.
- `JWT_SECRET`: at least 32 characters; used for signed 12-hour tokens.
- `ADMIN_API_KEY`: at least 24 characters; used only for trusted admin operations.
- `PORT`: API port, normally `4000`.
- `CORS_ORIGIN`: optional comma-separated browser origins.

Mobile:

- `EXPO_PUBLIC_API_URL`: reachable API URL.
  - iOS simulator: `http://localhost:4000`
  - Android emulator: `http://10.0.2.2:4000`
  - Physical phone: `http://<computer-LAN-IP>:4000`

Never commit `.env` files or credentials. `.env.example` files are templates only.

## Setup and commands

Install dependencies:

```sh
npm install
```

Apply the Neon schema:

```sh
node apps/api/scripts/apply-schema.mjs
```

Verify Neon tables and seed data:

```sh
node apps/api/scripts/verify-neon.mjs
```

Start the API:

```sh
npm run api
```

Check the API:

```sh
curl http://localhost:4000/health
```

Start the mobile app:

```sh
npm start
```

Platform shortcuts:

```sh
npm run android
npm run ios
npm run web
```

Required repository validation:

```sh
npm run typecheck
npm run build --workspace @dairyscan/api
```

The Android and iOS Expo bundles can be exported with:

```sh
npm exec --workspace @dairyscan/mobile expo export -- --platform android
npm exec --workspace @dairyscan/mobile expo export -- --platform ios
```

## Security rules for agents

- Never expose `DATABASE_URL`, `JWT_SECRET`, `ADMIN_API_KEY`, or passwords in source, logs, examples, commits, or mobile environment variables.
- Never log bearer tokens or password values.
- Keep Neon credentials server-side.
- Do not add public user registration unless explicitly requested and designed with secure validation.
- Use JWT `sub` for user identity on protected inventory and scan routes.
- Never implement an endpoint that accepts another user's ID for inventory access.
- Validate username, password, barcode, quantity, and product fields before database operations.
- Use parameterized Neon queries.
- Keep quantity values bounded and non-negative.
- Keep API response shapes aligned with mobile TypeScript types.
- Keep database schema changes aligned with API queries and mobile inventory types.
- Use HTTPS and secret-manager storage for production deployments.
- Rotate any credential or signing secret if it is exposed.

## Engineering conventions

- Mobile: Expo Router file-based routes, React Native components, strict TypeScript, Expo SecureStore for tokens.
- API: Express route middleware, Neon Serverless parameterized queries, strict TypeScript.
- State: React hooks and a small auth context; avoid adding a global store unless complexity requires it.
- Styling: React Native `StyleSheet.create` and the existing pale green/cream DairyScan visual theme.
- Errors: return concise user-safe API errors and log unexpected server errors without secrets.
- Database: use migrations or rerunnable idempotent SQL for schema changes.
- Validation: run `npm run typecheck` after code changes.

## Known work or deployment requirements

- Replace the fictional seed products with verified catalog data.
- Add a real admin UI or server-side command process if API-key provisioning is not sufficient.
- Use HTTPS and configure production CORS origins before deployment.
- The current login token is kept for 12 hours and may require a production refresh/logout policy.
- Account provisioning and password delivery must be handled securely by an administrator.
- The API's admin key is a shared secret, not a user session; deployment should protect and rotate it.
- No real expiration-date detection or food-safety determination is implemented; shelf-life fields are general guidance only.
- Package vulnerabilities reported by npm should be reviewed; do not apply breaking `npm audit fix --force` automatically.

## Validation status

The app has passed repository TypeScript checks and API compilation. Android and iOS Expo bundle exports were validated after implementation. The live configured Neon database has been initialized and verified to contain the `users`, `products`, and `product_counts` tables plus three seed products. The API health endpoint has returned an OK response on port 4000.
