# StockSync

A multi-warehouse inventory application built with React, TypeScript, Express, Node.js and MongoDB. Follow an item from a supplier receipt through reservation, warehouse transfer and customer delivery.

## Run the disposable demo

Use Node.js 24 from the repository root.

```sh
npm ci
npm run demo
```

Open http://127.0.0.1:3000 and sign in with **admin@stocksync.test** and **Inventory2026!**. These credentials only work in the sample database. Never use the demo with real data. The first run downloads MongoDB 7. On Debian 13 set MONGOMS_DISTRO=debian-12 if automatic binary selection fails. Stopping the demo discards changes.

### Five-minute walkthrough

1. Open Inventory and find MOU-01 in Delhi. The opening balance is eight.
2. Under Sales create a sale for Studio North with two mice. Inventory shows six available and two reserved. Ship the order to remove two physical units and release the reservation. Deliver it to include it in Reports.
3. Create a purchase for ten mice from Atlas Supply. Approve it and receive four. The order remains partial until you receive the other six.
4. Request a transfer from Delhi to Mumbai. Approve, dispatch and receive. Check Movements for matching source and destination entries.
5. Create a Sales employee under Employees. Sign in using a private window to compare access. Disable the account to revoke the session.

## Persistent setup

Copy .env.example to .env and configure a random JWT_SECRET (use `openssl rand -hex 32`), ADMIN_EMAIL and a unique ADMIN_PASSWORD (12 characters minimum, 72 bytes maximum). Admin credentials bootstrap the first account only. Change the password from the sidebar. Keep .env private.

**Docker Compose** — Run `docker compose up --build` and open http://127.0.0.1:3100. Compose initializes an isolated single-node replica set, overrides MONGODB_URI and keeps data in a named volume. Use `docker compose down` to stop. The database has no published port. This setup is for local use.

**Native development** — Set MONGODB_URI to a dedicated Atlas database or an initialized replica set. Standalone MongoDB cannot run the transactions. Use `npm run dev` for Vite on port 5173 with the API on port 3000. Run `npm run build && npm start` to serve the compiled client and API together.

**Deployment** — Build the Dockerfile with Node 24, run the image with HOST=0.0.0.0 and the settings above, and route HTTPS to PORT (default 3000). Set COOKIE_SECURE=true for HTTPS. Use an authenticated database, restricted network access and backups. GET /health is a process liveness check. Never deploy the demo command to a public endpoint.

## Permissions

| Role | Access |
| --- | --- |
| Admin | All operations, employee activation and audit log |
| Manager | Products, warehouses, partners, approvals, payments and reports |
| Warehouse | Stock adjustments, receiving and transfers |
| Sales | Customers, reservations, shipments and deliveries |

The API validates the JWT and checks account state on each request. Signing in replaces the previous session. Password changes require the current password and revoke the session. Passwords are bcrypt hashes. Cookies are HTTP-only and SameSite Strict.

## Engineering notes

- A compound unique index enforces one balance per SKU and warehouse. Product metadata, category, price and minimum are location-specific.
- Available units equal physical minus reserved. Transactions commit order state, balance changes, physical movement records and operational audit entries together. Failed multi-line orders roll back. Dispatch deducts stock and receipt credits the destination. Transfers must be received in full.
- Inventory CSV imports accept up to 200 new rows in one transaction. Use the manager Inventory export as a template. The headers are name, sku, category, warehouse, quantity, minimum, cost, price.
- The bell shows open work and restock targets. Data refreshes every 30 seconds. The suggestion adds seven days of estimated demand to the minimum using visible delivered orders created in the past 30 days. It is advisory and excludes incoming orders.
- Use the PDF button and browser print dialog for sales documents and purchase orders. Barcodes use Code 128. The inventory search accepts keyboard-style scanner input.
- Reports use creation dates of delivered sales, including discounts and GST. They are operational summaries. They do not provide statutory invoices or accounting. Payment is a manual flag. Returns cover whole unpaid delivered sales.
- Designed for portfolio-scale data. The dashboard fetches current records in memory, the latest 1,000 movements and up to 500 admin log entries. Refresh before retrying a manual adjustment after a connection failure.

## Checks

```sh
npm run build
npm test
```

Integration tests start a separate database and cover simultaneous withdrawals, rollback, partial receipts, reservations, duplicate shipment prevention, transfers and account revocation. For a browser smoke test start a fresh demo, run `npx playwright install chromium` and then `node tests/demo.mjs` in another terminal. The test changes demo stock.

GitHub Actions runs the build, integration tests, browser smoke test and Docker image build on pushes and pull requests.
