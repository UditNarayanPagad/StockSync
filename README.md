# StockSync

A local MERN inventory dashboard for tracking products across Mumbai, Delhi and Bengaluru. Built with TypeScript, React, Express and MongoDB.

## Try the demo

Use Node.js 24 and run from the repository root.

```sh
npm ci
npm run demo
```

Open http://127.0.0.1:3000. The demo downloads a MongoDB binary on first use and starts a disposable database. Changes disappear after shutdown. On Debian 13 use MONGOMS_DISTRO=debian-12 for the MongoDB 7 binary.

Filter by Delhi, find MOU-01 and add 3 units. The balance moves from 8 to 11 and clears the low-stock warning. Try removing 12 units to check the overdraft guard.

## Persistent development

Start local MongoDB on port 27017 or copy .env.example to .env and set MONGODB_URI to a dedicated development database. Keep credentials private.

- Run `npm run dev` and open http://localhost:5173. Vite proxies /api to Express on port 3000.
- Run `npm test` for isolated HTTP integration tests including concurrent withdrawals.
- Run `npm run build` then `npm start` to serve the compiled app on port 3000.

## Design

Each inventory document represents a SKU at one warehouse. A compound unique index prevents duplicates. Product names and thresholds are per location in this version. Counts range from zero to one million. Threshold warnings include the minimum itself.

| Method | Route | Purpose |
| --- | --- | --- |
| GET | /api/inventory | List inventory |
| POST | /api/inventory | Create a balance with name, sku, warehouse, quantity and minimum |
| POST | /api/inventory/:id/adjustments | Apply a signed integer delta |

The adjustment endpoint uses a conditional atomic increment. Two clients racing for the final unit receive one success and one conflict. Reload to see other users' changes. Adjustments are not idempotent, so verify the balance before retrying after a network failure.

## Scope

Local prototype only. Keep it private and use sample data. Authentication, role checks and a stock movement ledger are planned before shared use. Transfers and purchase orders come later.
