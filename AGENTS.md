# AGENTS.md

## Project summary

DairyScan is a cross-platform Expo / React Native TypeScript mobile app for Android and iOS. It provides username/password login, camera or manual barcode entry, an authenticated personal dairy inventory, quantity controls, product details, and scan history. It uses an Express + TypeScript REST API and Neon PostgreSQL. The mobile app must never connect directly to Neon or contain server credentials.

## Current architecture

- `apps/mobile`: Expo Router, React Native, and TypeScript mobile client.
- `apps/api`: Express 5, TypeScript, Neon Serverless PostgreSQL, bcrypt password hashing, JWT authentication, and rate limiting.
- `apps/api/database/schema.sql`: PostgreSQL schema for accounts and shopkeeper-owned products.
- `apps/api/scripts/apply-schema.mjs`: migrates older shared product data to owner-scoped rows, then applies the schema.
- `apps/api/scripts/verify-neon.mjs`: verifies required tables and shopkeeper-owned product columns.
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

- No public self-service account creation; the login screen's Sign up link only displays contact information for 9265533619.
- Admin creates accounts in the Admin tab or through protected admin endpoints.
- Accounts have either the `admin` or `shopkeeper` role. Admins set passwords, which are hashed with bcrypt before storage.
- Shopkeeper accounts store a shopkeeper name and shop location; admins can list, edit, reset passwords, and delete accounts.
- Account deletion also removes that user's inventory and scan history; the active and last admin accounts cannot be deleted or demoted.
- Shopkeepers create products and manage only their own product records and stock quantities. They cannot manage accounts.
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
- Camera permission is requested and handled in the inline bill builder and Add inventory page.
- Shopkeepers add a product by barcode and provide its name, price, category, brand, optional shelf life, and starting quantity.
- Product and inventory data is scoped to the authenticated shopkeeper; a product created by another shopkeeper is not visible.
- Camera scans stage items and requested quantities in a bill; stock is checked and deducted only when the bill is generated.
- Shopkeepers can set a per-bill INR unit price for each item; price overrides do not modify the catalog.
- Completed checkouts record bill totals and item quantities/prices for sales analytics.
- Admins can view analytics across accounts; shopkeepers can view only their own sales and stock analytics.
- Analytics defaults to today, with 7-day, 30-day, and all-time sales periods; low stock means 5 or fewer units.
- Plus/minus controls update the user's quantity.
- Product quantity is stored on the owner-scoped product row. A zero-quantity product remains saved and is hidden from the inventory list.
- Inventory and barcode search are local UI filtering over the user's inventory.
- Sign-out deletes the secure token.

### Inventory display and troubleshooting

- The Inventory screen shows the user's product list and its empty state before the bill builder; the bill builder remains on the same scrollable screen.
- An empty list is expected when the shopkeeper has no product rows. The legacy-data migration only assigns products with positive shopkeeper stock or scan history; it does not seed a shared catalog.
- A failed authenticated `GET /inventory` is a server/request error, not proof that stock is empty. Use the screen's retry action, then verify the authenticated route against the database used by the deployed API. A healthy `/health` response or an unauthenticated `401` does not verify the inventory database query.
- Mobile source changes do not update an already installed APK; rebuild and reinstall the APK to deliver UI changes.

### Shopkeeper products

- Only authenticated shopkeepers can create products.
- Each product stores its `product_id`, owner `user_id`, barcode, name, INR unit price, brand, category, description, optional shelf-life guidance, and quantity.
- Barcodes are unique per shopkeeper, not globally.
- Product search, detail, inventory, and checkout queries are restricted to the signed-in user's products.
- No products are globally seeded; each shopkeeper adds their own product records.

### Scan history

- Each successful inventory add inserts a user-scoped scan row.
- A successful bill checkout records its product scans in the authenticated user's history.
- The history tab reads the last 100 scans for the authenticated user.
- Scan history does not rely on a client-supplied device ID for normal authenticated use.

### Admin account management

- The requested admin account has username `9265533619` and is marked as `is_admin` in Neon.
- Admin sign-in receives `isAdmin: true` and the mobile app shows an Admin tab.
- Admins can create accounts with the `admin` or `shopkeeper` role from the user-management screen.
- Admins can list, edit, and delete accounts; shopkeeper name and location are editable account fields.

## Database schema

Neon PostgreSQL tables:

- `users`: account ID, lowercase unique username, bcrypt password hash, role, shopkeeper name, shop location, creation time.
- `products`: product ID, owning user ID, barcode, name, INR unit price, brand, category, description, shelf-life days, non-negative quantity, creation time, and update time. `(user_id, barcode)` is unique.
- `scans`: scan ID, authenticated user ID, legacy optional device ID, barcode, and scan time.
- `sales`: completed bill ID, authenticated seller ID, generation time, and bill total.
- `sale_items`: bill item snapshot with product name, quantity, unit price, and line total.

Key relationships:

- `products.user_id` references `users.id` with cascade deletion.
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

Authenticated with bearer JWT:

- `POST /products`: create a product owned by the authenticated shopkeeper; user ID comes from the verified JWT.
- `GET /products?q=<search>`: search the signed-in shopkeeper's products.
- `GET /products/:barcode`: get one of the signed-in shopkeeper's products.
- `GET /inventory`: get the signed-in user's inventory.
- `POST /inventory/:barcode/add`: add quantity and record a scan.
- `PUT /inventory/:barcode`: set quantity; zero is retained as a stock row and excluded from the inventory list.
- `POST /checkout`: atomically validate stock and bill prices, deduct the requested quantities, record scans, and return bill line items and totals. Optional unit-price overrides are bill-only.
- `GET /analytics?period=today|7d|30d|all`: sales and stock analytics scoped to the signed-in shopkeeper, or all accounts for admins.
- `GET /scans`: get the signed-in user's scan history.

The authenticated user ID must come from verified JWT `sub`, never from a request body or query parameter. Admin API keys must not appear in mobile code or public environment variables.

## Mobile structure

- `apps/mobile/app/_layout.tsx`: auth provider and signed-in route guard.
- `apps/mobile/app/login.tsx`: username/password login.
- `apps/mobile/app/signup.tsx`: contact-only account access information; does not create accounts.
- `apps/mobile/app/(tabs)/index.tsx`: shopkeeper-owned inventory, inline bill checkout, quantity controls, and inventory search.
- `apps/mobile/app/(tabs)/history.tsx`: authenticated scan history.
- `apps/mobile/app/(tabs)/analytics.tsx`: role-scoped sales and inventory analytics.
- `apps/mobile/app/(tabs)/admin.tsx`: admin landing page for account management.
- `apps/mobile/app/(tabs)/users.tsx`: admin-only account creation and user list, editing, and deletion.
- `apps/mobile/components/BuildBill.tsx`: bill scanning, cart staging, and checkout, embedded in Inventory.
- `apps/mobile/app/scanner.tsx`: standalone wrapper for the bill builder.
- `apps/mobile/app/add-item.tsx`: shopkeeper product creation with starting stock.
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

Verify Neon tables and ownership columns:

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

- Apply the schema migration to existing databases before running the updated API.
- Add a real admin UI or server-side command process if API-key provisioning is not sufficient.
- Use HTTPS and configure production CORS origins before deployment.
- The current login token is kept for 12 hours and may require a production refresh/logout policy.
- Account provisioning and password delivery must be handled securely by an administrator.
- The API's admin key is a shared secret, not a user session; deployment should protect and rotate it.
- No real expiration-date detection or food-safety determination is implemented; shelf-life fields are general guidance only.
- Package vulnerabilities reported by npm should be reviewed; do not apply breaking `npm audit fix --force` automatically.

## Validation status

The configured Neon database must be migrated by running `node apps/api/scripts/apply-schema.mjs`; verify the resulting shopkeeper-owned product schema with `node apps/api/scripts/verify-neon.mjs`. Local type checks do not confirm that a live database has been migrated.
