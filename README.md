# DairyScan

A cross-platform Expo / React Native app for tracking each user's dairy inventory with a camera barcode scanner or manual barcode entry. An Express API authenticates user accounts and stores per-user product quantities in Neon PostgreSQL. The mobile app never connects directly to the database.

## Requirements

- Node.js 20 or newer and npm
- A Neon PostgreSQL database
- Expo Go for quick device testing, or an Android/iOS development build

## Configure Neon and the API

1. Create a Neon database and copy its connection string.
2. Copy `apps/api/.env.example` to `apps/api/.env`. Set `DATABASE_URL` to the Neon connection string, `JWT_SECRET` to a random secret of at least 32 characters, and `ADMIN_API_KEY` to a separate random secret of at least 24 characters. Keep all three values on the server and out of the mobile app.
3. Run the SQL in `apps/api/database/schema.sql` in the Neon SQL editor (or run `node apps/api/scripts/apply-schema.mjs` from the repository root). It creates user accounts, products with INR unit prices, private per-user stock counts, user scan history, and three clearly fictional sample products. The script also migrates earlier installs.
4. From the repository root, install dependencies and start the API:

   ```sh
   npm install
   npm run api
   ```

The API listens on port 4000 by default. `GET /health` checks that the process is responding. Admin secrets should be generated and stored in a deployment secret manager for hosted environments.

## Deploy the API to Vercel

The backend is in `apps/api` and is ready to deploy as an Express application:

1. Import the repository in Vercel and set the project **Root Directory** to `apps/api` (or deploy that folder with the Vercel CLI).
2. Set these server-side environment variables in the Vercel project:
   - `DATABASE_URL`: Neon connection string
   - `JWT_SECRET`: random secret with at least 32 characters
   - `ADMIN_API_KEY`: separate random secret with at least 24 characters
   - `CORS_ORIGIN`: optional comma-separated allowed browser origins, such as your deployed Expo web URL
3. Deploy, then check `https://<your-vercel-domain>/health`.
4. Set the mobile app's `EXPO_PUBLIC_API_URL` to `https://<your-vercel-domain>` and rebuild or restart the app.

Vercel detects the Express app automatically. The local `apps/api/.env` file is excluded from deployment; configure secrets in Vercel instead. Never put database credentials, JWT secrets, or the admin key in mobile environment variables.

## Admin: create accounts and catalog products

There is no public sign-up. Admins can create accounts from the Admin tab, choosing `admin` or `shopkeeper` and setting the password. Shopkeeper accounts require a shopkeeper name and shop location. Passwords are hashed with bcrypt and never returned. Admins can view, edit, reset passwords for, and delete accounts. Deleting an account permanently removes its stock quantities and scan history; the current or last admin account cannot be deleted or demoted. Shopkeepers can scan products and update stock, but cannot manage catalog entries or accounts. Existing server-side provisioning via `ADMIN_API_KEY` remains available.

Example request (replace the values; do not commit real credentials):

```http
POST /admin/users
x-admin-api-key: <ADMIN_API_KEY>
Content-Type: application/json

{ "username": "sam", "password": "a-unique-password-at-least-10-chars", "role": "shopkeeper", "shopkeeperName": "Sam Patel", "shopLocation": "Pune" }
```

New accounts receive a zero-quantity stock row for every catalog product. Adding a product creates a zero-quantity row for each existing account. To add a barcode that is not in the catalog, an admin can call `POST /admin/products` with the same admin header and product fields: `barcode`, `name`, `unitPrice` (INR), and optional `brand`, `category`, `description`, `shelfLifeDays`. Users can only add barcodes already in the catalog. Keep the admin key on the server/admin workstation; never put it in the Expo app.

## Configure and run the mobile app

1. Copy `apps/mobile/.env.example` to `apps/mobile/.env` and set `EXPO_PUBLIC_API_URL` to the API's reachable address:
   - iOS Simulator: `http://localhost:4000`
   - Android Emulator: `http://10.0.2.2:4000`
   - Physical phone: `http://<your-computer-LAN-IP>:4000` (phone and computer must be on the same network)
2. In another terminal at the repository root, run:

   ```sh
   npm start
   ```
3. Open the project in Expo Go or an installed simulator. Camera barcode scanning requires camera permission; a physical device is recommended for testing.

You can also use `npm run android`, `npm run ios`, or `npm run web`. Building and signing a native iOS app requires macOS locally; Windows users can test on a physical iPhone with Expo Go or use a cloud build service for store-ready binaries.

## Features

- Barcode scanning for common retail formats (EAN-8, EAN-13, UPC-A, UPC-E, and Code 128)
- Username/password login; no public registration
- Per-user stock with quantity adjustment and isolation enforced by the API's authenticated user ID
- Admin-created accounts with `admin` or `shopkeeper` roles; all passwords are set by an admin
- Admin account list with editing, optional password reset, and confirmed deletion
- Shopkeeper profiles include a name and shop location
- A user/product stock row initialized to zero for every catalog product
- Manual barcode entry with quantity input to add stock
- Camera scanning stages products and requested quantities in a bill; stock is checked and deducted only when the bill is generated
- Shopkeepers can set or override a per-item INR price while preparing a bill; overrides do not change catalog prices
- INR item subtotals and bill total
- A formatted bill screen after checkout, without barcodes, with print / save-as-PDF on all platforms and PDF sharing on Android/iOS
- Sales analytics for revenue, bills, units sold, best-selling products, stock on hand, and low stock; admins see all accounts while shopkeepers see only their own
- Recent scan history associated with the authenticated account
- Password hashes stored with bcrypt and 12-hour signed API tokens stored in the device secure store
- Camera permission handling and helpful API-unavailable states

The sample shelf-life value is general product guidance, not an expiration-date detector or food-safety assessment. Replace the sample catalog with product information you have verified.

## API routes

- `POST /auth/login` — exchange `{ "username": "...", "password": "..." }` for a bearer token
- `POST /admin/users` — create a user; protected by `x-admin-api-key`
- `POST /admin/accounts` — create a user with an `admin` or `shopkeeper` role; protected by an admin bearer account
- `GET /admin/accounts` — list users; protected by an admin bearer account
- `PUT /admin/accounts/:id` — update account details and optionally reset its password; protected by an admin bearer account
- `DELETE /admin/accounts/:id` — permanently delete an account and its stock/history; protected by an admin bearer account
- `POST /admin/products` — add a product to the barcode catalog; protected by an admin bearer account
- `PUT /admin/products/:barcode` — update product details and INR unit price; protected by an admin bearer account
- `GET /products?q=<search>` and `GET /products/:barcode` — authenticated catalog lookups
- `GET /inventory` — list the signed-in user's product quantities
- `GET /analytics?period=today|7d|30d|all` — sales and inventory analytics; admins see all accounts and shopkeepers see only their own
- `POST /inventory/:barcode/add` — add quantity (defaults to 1) and record a scan
- `PUT /inventory/:barcode` — set quantity; setting it to `0` keeps a zero-quantity stock row
- `POST /checkout` — atomically verify prices and available stock, deduct bill quantities, and return the bill data used to create the PDF; optional per-item `unitPrice` overrides apply to that bill only
- `GET /scans` — list scan history for the signed-in user

All user inventory and history routes derive the account ID from the verified bearer token; clients cannot choose another user's ID. Admin endpoints should only be called from a trusted server/admin tool. Use HTTPS in deployment and rotate leaked credentials or signing keys.

Sales analytics includes checkouts recorded after the sales tables are installed. Earlier scan history did not retain bill quantities or prices and cannot be used to reconstruct past sales.

## Type-check

Run `npm run typecheck` from the repository root.
