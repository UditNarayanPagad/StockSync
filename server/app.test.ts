import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import mongoose from "mongoose";
import { app } from "./app.js";
import { bootstrap } from "./auth.js";
import { setup, Stock, Deal } from "./operations.js";
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
test("authenticated inventory lifecycle", async (t) => {
  const db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  t.after(async () => {
    await mongoose.disconnect();
    await db.stop();
  });
  await mongoose.connect(db.getUri());
  const password = "testpass12345";
  Object.assign(process.env, {
    JWT_SECRET: "x".repeat(40),
    ADMIN_EMAIL: "admin@example.com",
    ADMIN_PASSWORD: password,
  });
  await bootstrap();
  await setup();
  const server = app.listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
  });
  await once(server, "listening");
  const addr = server.address();
  assert(addr && typeof addr === "object");
  let cookie = "";
  const call = (path: string, body?: unknown) =>
    fetch("http://127.0.0.1:" + addr.port + "/api/" + path, {
      method: body ? "POST" : "GET",
      headers: { cookie, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  async function post(path: string, body: unknown, status = 201) {
    const r = await call(path, body);
    assert.equal(r.status, status, path + " " + (await r.text()));
  }
  async function login(email: string) {
    const r = await call("login", { email, password });
    assert.equal(r.status, 200);
    cookie = r.headers.get("set-cookie")!.split(";")[0];
  }
  assert.equal((await call("state")).status, 401);
  await login("admin@example.com");
  const admin = cookie;
  const row = {
    sku: "KB",
    name: "Keyboard",
    quantity: 1,
    minimum: 2,
    warehouse: "Delhi",
  };
  await post("inventory", { ...row, quantity: -1 }, 400);
  await post("inventory", row);
  await post("inventory", row, 409);
  const adjust = "inventory/" + (await Stock.findOne())!.id + "/adjustments";
  const withdraw = () => call(adjust, { delta: -1, reason: "count" });
  assert.deepEqual(
    (await Promise.all([withdraw(), withdraw()])).map((r) => r.status).sort(),
    [200, 409],
  );
  for (const kind of ["Customer", "Supplier"])
    await post("entries", { kind, name: "North" });
  async function create(kind: "Purchase" | "Sale" | "Transfer", units: number) {
    await post("orders", {
      kind,
      warehouse: "Delhi",
      partner: kind === "Transfer" ? "Mumbai" : "North",
      lines: [{ sku: "KB", units }],
    });
    return "orders/" + (await Deal.findOne({ kind }))!.id;
  }
  const po = await create("Purchase", 10);
  await post(po, { action: "Approve" }, 200);
  await post(po, { action: "Receive", amounts: [3] }, 200);
  await post(po, { action: "Receive", amounts: [8] }, 409);
  await post(po, { action: "Receive", amounts: [7] }, 200);
  await post(
    "orders",
    {
      kind: "Sale",
      partner: "North",
      warehouse: "Delhi",
      lines: [
        { sku: "KB", units: 4 },
        { sku: "BAD", units: 1 },
      ],
    },
    409,
  );
  assert.equal((await Stock.findOne())!.reserved, 0);
  const sale = await create("Sale", 6);
  await post(adjust, { delta: -5, reason: "count" }, 409);
  await post(sale, { action: "Ship" }, 200);
  await post(sale, { action: "Ship" }, 409);
  await post(sale, { action: "Deliver" }, 200);
  const transfer = await create("Transfer", 4);
  for (const action of ["Approve", "Dispatch", "Receive"])
    await post(transfer, { action }, 200);
  assert.equal((await Stock.findOne({ warehouse: "Mumbai" }))!.quantity, 4);
  assert.equal((await Stock.findOne({ warehouse: "Delhi" }))!.quantity, 0);
  const email = "sales@example.com";
  await post("employees", { email, password, role: "Sales" });
  const users = await (await call("employees")).json();
  await login(email);
  await post("inventory", row, 403);
  assert.equal((await call("logs")).status, 403);
  const sales = cookie;
  cookie = admin;
  await post(
    "employees/" + users.find((u: { email: string }) => u.email === email)._id,
    { active: false },
    200,
  );
  cookie = sales;
  assert.equal((await call("state")).status, 401);
});
