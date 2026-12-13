import mongoose from "mongoose";
import { Router, type RequestHandler } from "express";
import { z } from "zod";
import {
  order,
  product,
  directory,
  label,
  type Product,
  type Order,
} from "../inventory.js";
import { allow, Log } from "./auth.js";
mongoose.set("transactionAsyncLocalStorage", true);
const schema = new mongoose.Schema<Product & { reserved: number }>(
  {
    sku: String,
    name: String,
    warehouse: String,
    quantity: Number,
    minimum: Number,
    reserved: { type: Number, default: 0 },
    category: { type: String, default: "General" },
    cost: { type: Number, default: 0 },
    price: { type: Number, default: 0 },
  },
  { timestamps: true },
);
schema.index({ sku: 1, warehouse: 1 }, { unique: true });
export const Stock = mongoose.model("Stock", schema);
const entries = new mongoose.Schema({
  kind: String,
  name: String,
  contact: String,
});
entries.index({ kind: 1, name: 1 }, { unique: true });
export const Entry = mongoose.model("Entry", entries);
export const Deal = mongoose.model(
  "Order",
  new mongoose.Schema<Order>(
    {
      kind: String,
      partner: String,
      warehouse: String,
      lines: [{ sku: String, units: Number, rate: Number }],
      tax: Number,
      discount: Number,
      status: String,
      paid: { type: Boolean, default: false },
      received: [Number],
      creator: String,
    },
    { timestamps: true },
  ),
);
export const Move = mongoose.model(
  "Movement",
  new mongoose.Schema({
    actor: String,
    sku: String,
    warehouse: String,
    delta: Number,
    balance: Number,
    reason: String,
    created: { type: Date, default: Date.now },
  }),
);
export async function setup() {
  await Promise.all([
    Stock.init(),
    Entry.init(),
    Deal.init(),
    Move.init(),
    Log.init(),
  ]);
  for (const name of new Set([
    "Delhi",
    "Mumbai",
    "Bengaluru",
    ...(await Stock.distinct("warehouse")),
  ]))
    await Entry.updateOne(
      { name, kind: "Warehouse" },
      { $setOnInsert: { contact: "" } },
      { upsert: true },
    );
  await Stock.updateMany(
    { reserved: { $exists: false } },
    { $set: { reserved: 0 } },
  );
}
function check(ok: unknown, error: string): asserts ok {
  if (!ok) throw Object.assign(Error(error), { status: 409 });
}
const managers = allow("Manager");
export const api = Router();
api.get("/state", async (_, res) => {
  const { role } = res.locals.user;
  const manager = ["Manager", "Admin"].includes(role);
  const stock = await Stock.find().select(manager ? "" : "-cost");
  const orders = await Deal.find(
    manager
      ? {}
      : { kind: role === "Sales" ? "Sale" : { $in: ["Transfer", "Purchase"] } },
  ).sort({ _id: -1 });
  const entries = await Entry.find(
    manager
      ? {}
      : {
          kind:
            role === "Sales" ? { $in: ["Warehouse", "Customer"] } : "Warehouse",
        },
  );
  res.json({
    user: res.locals.user,
    stock,
    entries,
    orders,
    moves:
      role === "Sales" ? [] : await Move.find().sort({ _id: -1 }).limit(1000),
  });
});
api.get("/inventory", async (_, res) =>
  res.json(
    await Stock.find()
      .select(
        ["Manager", "Admin"].includes(res.locals.user.role) ? "" : "-cost",
      )
      .sort({ name: 1, warehouse: 1 }),
  ),
);
function command(
  event: string,
  run: (
    body: unknown,
    id: string,
    actor: string,
    role: string,
  ) => Promise<string>,
): RequestHandler {
  return async (req, res) => {
    const { email, role } = res.locals.user;
    await mongoose.connection.transaction(async () => {
      const detail = await run(
        req.body,
        String(req.params.id || ""),
        email,
        role,
      );
      await Log.create({ actor: email, event, detail });
    });
    res.status(req.params.id ? 200 : 201).json({});
  };
}
api.post(
  "/entries",
  allow("Manager", "Sales"),
  command("Directory entry", async (body, _, actor, role) => {
    const data = directory.parse(body);
    check(
      role !== "Sales" || data.kind === "Customer",
      "Only customer creation allowed",
    );
    await Entry.create(data);
    return data.kind + " · " + data.name;
  }),
);
async function record(
  row: Product,
  delta: number,
  reason: string,
  actor: string,
) {
  await Move.create({
    sku: row.sku,
    warehouse: row.warehouse,
    delta,
    balance: row.quantity,
    reason,
    actor,
  });
}
api.post(
  "/inventory",
  managers,
  command("Added stock", async (body, _, actor) => {
    const rows = z
      .array(product)
      .min(1)
      .max(200)
      .parse(Array.isArray(body) ? body : [body]);
    for (const row of rows) {
      check(
        await Entry.exists({ kind: "Warehouse", name: row.warehouse }),
        "Unknown warehouse",
      );
      await Stock.create(row);
      await record(row, row.quantity, "Opening", actor);
    }
    return rows.map((r) => r.sku + " " + r.warehouse).join(", ");
  }),
);
api.post(
  "/inventory/:id/edit",
  managers,
  command("Product updated", async (body, id) => {
    const changes = product
      .pick({
        name: true,
        minimum: true,
        cost: true,
        price: true,
        category: true,
      })
      .parse(body);
    const row = await Stock.findByIdAndUpdate(id, changes);
    check(row, "Unknown item");
    return row.sku + " " + row.warehouse + " " + JSON.stringify(changes);
  }),
);
async function change(
  sku: string,
  warehouse: string,
  delta: number,
  hold: number,
  reason: string,
  actor: string,
) {
  const row = await Stock.findOne({ sku, warehouse });
  check(row, "Missing SKU " + sku + " in " + warehouse);
  row.quantity += delta;
  row.reserved += hold;
  check(
    row.quantity >= row.reserved &&
      row.reserved >= 0 &&
      row.quantity <= 1000000,
    "Insufficient available stock or capacity for " + sku,
  );
  await row.save();
  if (delta) await record(row, delta, reason, actor);
}
api.post(
  "/inventory/:id/adjustments",
  allow("Manager", "Warehouse"),
  command("Stock adjusted", async (body, id, actor) => {
    const { delta, reason } = z
      .object({ delta: z.int().refine((n) => n !== 0), reason: label })
      .parse(body);
    const row = await Stock.findById(id);
    check(row, "Unknown stock");
    await change(row.sku, row.warehouse, delta, 0, reason, actor);
    return row.sku + " " + delta + " " + reason;
  }),
);
api.post(
  "/orders",
  command("Order created", async (body, _, creator, role) => {
    const data = order.parse(body);
    const { kind, warehouse, partner, lines } = data;
    check(role !== "Sales" || kind === "Sale", "Sales only");
    check(role !== "Warehouse" || kind === "Transfer", "Transfers only");
    check(
      await Entry.exists({
        kind:
          kind === "Transfer"
            ? "Warehouse"
            : kind === "Sale"
              ? "Customer"
              : "Supplier",
        name: partner,
      }),
      "Unknown destination or contact",
    );
    check(
      kind !== "Transfer" || partner !== warehouse,
      "Choose another destination",
    );
    check(
      new Set(lines.map((l) => l.sku)).size === lines.length,
      "Combine duplicate SKUs",
    );
    for (const line of lines) {
      check(
        await Stock.exists({ sku: line.sku, warehouse }),
        "Unknown product",
      );
      if (kind === "Sale")
        await change(line.sku, warehouse, 0, line.units, "Reserve", creator);
    }
    const d = await Deal.create({
      ...data,
      status: kind === "Sale" ? "Reserved" : "Pending",
      received: lines.map(() => 0),
      creator,
    });
    return kind + " " + d.id;
  }),
);
api.post(
  "/orders/:id",
  command("Order transition", async (body, id, actor, role) => {
    const { action, amounts } = z
      .object({ action: label, amounts: z.array(z.int().min(0)).optional() })
      .parse(body);
    const d = await Deal.findById(id);
    check(d, "Unknown order");
    const { kind, warehouse, partner, status, lines } = d;
    const sale = kind === "Sale",
      transfer = kind === "Transfer";
    const manager = ["Manager", "Admin"].includes(role);
    check(manager || (role === "Sales" ? sale : !sale), "Wrong role");
    const transition: Record<string, string> = {};
    if (status === "Pending" && manager)
      Object.assign(transition, { Approve: "Approved", Reject: "Rejected" });
    if (["Pending", "Approved", "Reserved"].includes(status))
      transition.Cancel = "Cancelled";
    if (status === "Reserved") transition.Ship = "Shipped";
    if (status === "Shipped") transition.Deliver = "Delivered";
    if (status === "Delivered" && manager && !d.paid)
      transition.Return = "Returned";
    if (transfer && status === "Approved") transition.Dispatch = "In transit";
    if (
      status === "In transit" ||
      (!transfer && ["Approved", "Partial"].includes(status))
    )
      transition.Receive = "Completed";
    if (
      manager &&
      !transfer &&
      !d.paid &&
      ["Delivered", "Completed"].includes(status)
    )
      transition.Pay = status;
    check(Object.hasOwn(transition, action), "Action unavailable");
    if (action === "Pay") d.paid = true;
    if (action === "Receive" && !transfer)
      check(
        amounts &&
          amounts.length === lines.length &&
          amounts.some((n) => n > 0),
        "Enter quantities received",
      );
    for (const [i, { sku, units }] of lines.entries()) {
      const reason = action + " " + id;
      if (action === "Cancel" && sale)
        await change(sku, warehouse, 0, -units, reason, actor);
      if (action === "Ship" || action === "Dispatch")
        await change(sku, warehouse, -units, sale ? -units : 0, reason, actor);
      if (action === "Return")
        await change(sku, warehouse, units, 0, reason, actor);
      if (action === "Receive") {
        const n = transfer ? units : amounts![i];
        check(d.received[i] + n <= units, "Quantity exceeds outstanding order");
        if (transfer && !(await Stock.exists({ sku, warehouse: partner }))) {
          const source = await Stock.findOne({ sku, warehouse });
          check(source, "Source missing");
          const { name, minimum, price, cost, category } = source;
          await Stock.create({
            name,
            minimum,
            price,
            cost,
            category,
            sku,
            warehouse: partner,
            quantity: 0,
          });
        }
        if (n)
          await change(
            sku,
            transfer ? partner : warehouse,
            n,
            0,
            reason,
            actor,
          );
        d.received[i] += n;
        if (d.received[i] < units) transition.Receive = "Partial";
      }
    }
    d.status = transition[action];
    await d.save();
    return action + " " + id;
  }),
);
