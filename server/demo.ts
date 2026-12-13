import { MongoMemoryServer } from "mongodb-memory-server-core";
import mongoose from "mongoose";
import { app, Stock } from "./app.js";
const db = await MongoMemoryServer.create();
await mongoose.connect(db.getUri());
await Stock.init();
await Stock.insertMany([
  {
    name: "Wireless mouse",
    sku: "MOU-01",
    warehouse: "Delhi",
    quantity: 8,
    minimum: 10,
  },
  {
    name: "Wireless mouse",
    sku: "MOU-01",
    warehouse: "Mumbai",
    quantity: 54,
    minimum: 10,
  },
  {
    name: "USB-C hub",
    sku: "HUB-03",
    warehouse: "Bengaluru",
    quantity: 0,
    minimum: 5,
  },
  {
    name: "Mechanical keyboard",
    sku: "KEY-02",
    warehouse: "Delhi",
    quantity: 29,
    minimum: 8,
  },
]);
const server = app.listen(3000, "127.0.0.1", () =>
  console.log("Temporary demo at http://127.0.0.1:3000"),
);
async function shutdown() {
  server.close();
  await mongoose.disconnect();
  await db.stop();
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
