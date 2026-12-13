import express, { type ErrorRequestHandler } from "express";
import helmet from "helmet";
import mongoose from "mongoose";
import { product, adjustment } from "../inventory.js";

const schema = new mongoose.Schema(
  {
    sku: String,
    name: String,
    warehouse: String,
    quantity: Number,
    minimum: Number,
  },
  { timestamps: true },
);
schema.index({ sku: 1, warehouse: 1 }, { unique: true });
export const Stock = mongoose.model("Stock", schema);
export const app = express();
app.use(
  helmet({
    strictTransportSecurity: false,
    contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } },
  }),
  express.json({ limit: "8kb" }),
);
app.get("/api/inventory", async (_, res) => {
  res.json(await Stock.find().sort({ name: 1, warehouse: 1 }).lean());
});
app.post("/api/inventory", async (req, res) => {
  const input = product.safeParse(req.body);
  if (!input.success)
    return res
      .status(400)
      .json({ error: "Check product details and whole unit counts." });
  res.status(201).json(await Stock.create(input.data));
});
app.post("/api/inventory/:id/adjustments", async (req, res) => {
  const input = adjustment.safeParse(req.body);
  if (!input.success || !mongoose.isObjectIdOrHexString(req.params.id))
    return res.status(400).json({ error: "Invalid adjustment." });
  const { delta } = input.data;
  // Check and update in one write so concurrent withdrawals cannot overdraw stock.
  const row = await Stock.findOneAndUpdate(
    { _id: req.params.id, quantity: { $gte: -delta, $lte: 1000000 - delta } },
    { $inc: { quantity: delta } },
    { returnDocument: "after" },
  );
  if (!row)
    return res
      .status(409)
      .json({
        error:
          "Stock unavailable or adjustment outside 0–1,000,000 units. Refresh and retry.",
      });
  res.json(row);
});
app.use(express.static("client/dist"));
const errors: ErrorRequestHandler = (err, _, res, _next) => {
  if (err.code === 11000)
    return res
      .status(409)
      .json({ error: "SKU already exists in this warehouse." });
  if (err.status === 400 || err.status === 413)
    return res.status(err.status).json({ error: "Invalid request body." });
  console.error(err.name);
  res.status(500).json({ error: "Inventory service unavailable." });
};
app.use(errors);
