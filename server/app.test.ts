import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import { app, Stock } from "./app.js";
test("inventory constraints and simultaneous withdrawals", async (t) => {
  const db = await MongoMemoryServer.create();
  t.after(async () => {
    await mongoose.disconnect();
    await db.stop();
  });
  await mongoose.connect(db.getUri());
  await Stock.init();
  const server = app.listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
  });
  await once(server, "listening");
  const addr = server.address();
  assert(addr && typeof addr === "object");
  const url = "http://127.0.0.1:" + addr.port + "/api/inventory";
  const post = (body: unknown, path = "") =>
    fetch(url + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const row = {
    sku: "kb",
    name: "Keyboard",
    quantity: 1,
    minimum: 2,
    warehouse: "Delhi",
  };
  assert.equal((await post({ ...row, quantity: -1 })).status, 400);
  const created = await post(row);
  assert.equal(created.status, 201);
  const { _id } = await created.json();
  assert.equal((await post({ ...row, sku: "KB" })).status, 409);
  assert.equal((await post({ ...row, warehouse: "Mumbai" })).status, 201);
  const withdraw = () => post({ delta: -1 }, "/" + _id + "/adjustments");
  assert.deepEqual(
    (await Promise.all([withdraw(), withdraw()])).map((r) => r.status).sort(),
    [200, 409],
  );
  const rows = await (await fetch(url)).json();
  assert.deepEqual(
    rows.map((r: { quantity: number }) => r.quantity),
    [0, 1],
  );
});
