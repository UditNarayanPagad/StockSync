import { bootstrap } from "./auth.js";
import { setup } from "./operations.js";
import { existsSync } from "node:fs";
import mongoose from "mongoose";
import { app } from "./app.js";
if (existsSync(".env")) process.loadEnvFile();
await mongoose.connect(
  process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/stocksync",
);
await bootstrap();
await setup();
app.listen(
  Number(process.env.PORT || 3000),
  process.env.HOST || "127.0.0.1",
  () => console.log("StockSync API listening on localhost:3000"),
);
