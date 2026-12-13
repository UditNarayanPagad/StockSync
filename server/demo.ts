import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { app } from "./app.js";
import { bootstrap } from "./auth.js";
import { setup, Entry, Stock, Deal } from "./operations.js";
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.ADMIN_EMAIL = "admin@stocksync.test";
process.env.ADMIN_PASSWORD = "Inventory2026!";
const db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
await mongoose.connect(db.getUri());
await bootstrap();
await setup();
await Entry.create([
  { kind: "Supplier", name: "Atlas Supply" },
  { kind: "Customer", name: "Studio North" },
]);
for (const [i, name] of [
  "Wireless mouse",
  "USB-C hub",
  "Mechanical keyboard",
  "Studio headphones",
  "4K monitor",
  "Laptop stand",
  "Portable SSD",
  "HD webcam",
].entries()) {
  const sku =
    ["MOU", "HUB", "KEY", "AUD", "MON", "STD", "SSD", "CAM"][i] + "-01";
  const cost = [540, 820, 2500, 1600, 16000, 600, 4500, 1100][i];
  const warehouse = ["Delhi", "Mumbai", "Bengaluru"][i % 3];
  const price = cost * 1.5;
  await Stock.create({
    name,
    sku,
    warehouse,
    price,
    cost,
    minimum: 10,
    quantity: [8, 0, 29, 45, 15, 82, 22, 6][i],
    category: i % 2 ? "Accessories" : "Electronics",
  });
  await Deal.create({
    kind: "Sale",
    partner: "Studio North",
    warehouse,
    lines: [{ sku, units: i + 1, rate: price }],
    tax: 0,
    discount: 0,
    status: "Delivered",
    paid: i % 2 === 0,
    creator: process.env.ADMIN_EMAIL,
    createdAt: new Date(Date.now() - i * 86400000),
  });
}
const server = app.listen(
  Number(process.env.PORT || 3000),
  process.env.HOST || "127.0.0.1",
  () => console.log("Demo ready · admin@stocksync.test / Inventory2026!"),
);
async function shutdown() {
  server.close();
  await mongoose.disconnect();
  await db.stop();
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
