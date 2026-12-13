import express, { type RequestHandler } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { randomUUID } from "node:crypto";

export const User = mongoose.model(
  "User",
  new mongoose.Schema({
    email: { type: String, unique: true, required: true },
    role: { type: String, required: true },
    hash: { type: String, required: true, select: false },
    active: { type: Boolean, default: true },
    session: String,
  }),
);
export const Log = mongoose.model(
  "Log",
  new mongoose.Schema({
    actor: String,
    event: String,
    detail: String,
    created: { type: Date, default: Date.now },
  }),
);
const credentials = z.object({
  email: z.email().toLowerCase(),
  password: z
    .string()
    .min(12)
    .refine((v) => Buffer.byteLength(v) <= 72),
});
const account = credentials.extend({
  role: z.enum(["Admin", "Manager", "Warehouse", "Sales"]),
});
const key = () => process.env.JWT_SECRET!;
export async function bootstrap() {
  if (!key() || key().length < 32)
    throw Error("Set JWT_SECRET to at least 32 random characters");
  await User.init();
  if (!(await User.exists({ role: "Admin" }))) {
    const { email, password } = credentials.parse({
      email: process.env.ADMIN_EMAIL,
      password: process.env.ADMIN_PASSWORD,
    });
    await User.create({
      email,
      role: "Admin",
      hash: await bcrypt.hash(password, 12),
    });
  }
}
export const auth = express.Router();
auth.post(
  "/login",
  rateLimit({ windowMs: 60000, limit: 15 }),
  async (req, res) => {
    const input = credentials.safeParse(req.body);
    const user = input.success
      ? await User.findOne({ email: input.data.email, active: true }).select(
          "+hash",
        )
      : null;
    if (!user || !(await bcrypt.compare(req.body.password, user.hash)))
      return res.status(401).json({ error: "Invalid email or password" });
    user.session = randomUUID();
    await user.save();
    res.cookie(
      "token",
      jwt.sign({ sid: user.session }, key(), {
        subject: user.id,
        expiresIn: "8h",
      }),
      {
        httpOnly: true,
        sameSite: "strict",
        secure: process.env.COOKIE_SECURE === "true",
        maxAge: 28800000,
      },
    );
    res.json({ email: user.email, role: user.role });
  },
);
auth.use(async (req, res, next) => {
  let payload;
  try {
    payload = jwt.verify(req.cookies.token, key(), {
      algorithms: ["HS256"],
    }) as jwt.JwtPayload;
  } catch {}
  const user =
    payload?.sid &&
    (await User.findOne({
      _id: payload.sub,
      active: true,
      session: payload.sid,
    }));
  if (!user) return res.status(401).json({ error: "Please sign in" });
  res.locals.user = { email: user.email, role: user.role };
  next();
});
export function allow(...roles: string[]): RequestHandler {
  return (_, res, next) =>
    ["Admin", ...roles].includes(res.locals.user.role)
      ? next()
      : res.status(403).json({ error: "Permission denied" });
}
auth.post("/logout", async (_, res) => {
  await User.updateOne(
    { email: res.locals.user.email },
    { $unset: { session: 1 } },
  );
  res.clearCookie("token").json({});
});
auth.get("/employees", allow(), async (_, res) =>
  res.json(await User.find().select("email role active")),
);
auth.post("/employees", allow(), async (req, res) => {
  const { email, role, password } = account.parse(req.body);
  await User.create({ email, role, hash: await bcrypt.hash(password, 12) });
  await Log.create({
    actor: res.locals.user.email,
    event: "Account created",
    detail: email,
  });
  res.status(201).json({});
});
auth.post("/employees/:id", allow(), async (req, res) => {
  const active = z.boolean().parse(req.body.active);
  const user = await User.findOneAndUpdate(
    { _id: req.params.id, email: { $ne: res.locals.user.email } },
    { active, $unset: { session: 1 } },
  );
  if (!user)
    return res.status(409).json({ error: "Cannot change this account" });
  await Log.create({
    actor: res.locals.user.email,
    event: active ? "Enabled" : "Disabled",
    detail: user.email,
  });
  res.json({});
});
auth.get("/logs", allow(), async (_, res) =>
  res.json(await Log.find().sort({ _id: -1 }).limit(500)),
);
auth.post(
  "/password",
  rateLimit({ windowMs: 60000, limit: 6 }),
  async (req, res) => {
    const { email } = res.locals.user;
    const { password } = credentials.parse({
      email,
      password: req.body.password,
    });
    const user = await User.findOne({ email }).select("+hash");
    if (
      !user ||
      !(await bcrypt.compare(z.string().parse(req.body.current), user.hash))
    )
      return res.status(403).json({ error: "Current password is incorrect" });
    user.hash = await bcrypt.hash(password, 12);
    user.session = undefined;
    await user.save();
    await Log.create({
      actor: email,
      event: "Password changed",
      detail: email,
    });
    res.clearCookie("token").json({});
  },
);
