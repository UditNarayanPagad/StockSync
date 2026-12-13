import { existsSync } from "node:fs";
import mongoose from "mongoose";
import { app, Stock } from "./app.js";
if (existsSync(".env")) process.loadEnvFile();
await mongoose.connect(
  process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/stocksync",
);
await Stock.init();
app.listen(3000, "127.0.0.1", () =>
  console.log("StockSync API listening on localhost:3000"),
);
