import express, { type ErrorRequestHandler } from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { auth } from "./auth.js";
import { api } from "./operations.js";
export const app = express();
app.use(
  helmet({
    strictTransportSecurity: false,
    contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } },
  }),
  cookieParser(),
  express.json({ limit: "128kb" }),
);
app.get("/health", (_, res) => res.json({ ok: true }));
app.use(
  "/api",
  (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (
      req.method !== "GET" &&
      (!req.is("application/json") ||
        req.get("sec-fetch-site") === "cross-site")
    )
      return res.status(403).json({ error: "JSON required" });
    next();
  },
  auth,
  api,
);
app.use(express.static("client/dist"));
const errors: ErrorRequestHandler = (err, _, res, _next) => {
  if (err.code === 11000)
    return res
      .status(409)
      .json({ error: "Duplicate email, name or warehouse SKU" });
  if (
    err.name === "ZodError" ||
    err.name === "CastError" ||
    err.status === 400 ||
    err.status === 413
  )
    return res
      .status(400)
      .json({ error: err.issues?.[0]?.path.join(".") + " — invalid value" });
  if (err.status === 409) return res.status(409).json({ error: err.message });
  console.error(err.name);
  res.status(500).json({ error: "Service unavailable" });
};
app.use(errors);
