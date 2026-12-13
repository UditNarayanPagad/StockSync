import React, { useState, useEffect, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  Boxes,
  LayoutDashboard,
  Package,
  Warehouse,
  Users,
  ShoppingBag,
  Truck,
  ArrowRightLeft,
  Activity,
  ChartColumn,
  Shield,
  History,
  LogOut,
  Bell,
  RefreshCw,
  Plus,
  Search,
  Menu,
  Download,
  Barcode,
  X,
  Contact,
} from "lucide-react";
import Papa from "papaparse";
import jsbarcode from "jsbarcode";
import type { Product, Order } from "../inventory.js";
import "./style.css";
type Ident = { _id: string };
type Item = Product & Ident & { reserved: number };
type Deal = Order & Ident;
type User = { email: string; role: string };
type State = {
  user: User;
  stock: Item[];
  orders: Deal[];
  entries: { kind: string; name: string; contact: string }[];
  moves: {
    sku: string;
    delta: number;
    balance: number;
    warehouse: string;
    reason: string;
    actor: string;
    created: string;
  }[];
};
type Modal = {
  title: string;
  path?: string;
  fields: ReactNode;
  extra?: object;
};
const money = (n: number) =>
  n.toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  });
const date = (s: string | Date) =>
  new Date(s).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const available = (i: Item) => i.quantity - i.reserved;
const total = (d: Deal) =>
  d.lines.reduce((s, l) => s + l.rate * l.units, 0) *
  (1 - d.discount / 100) *
  (1 + d.tax / 100);
const field = (
  name: string,
  title: string,
  v: string | number = "",
  type = "text",
) => (
  <label key={name}>
    {title}
    <input
      name={name}
      type={type}
      required
      minLength={type === "password" ? 12 : undefined}
      step={
        ["cost", "price", "tax", "discount"].includes(name) ||
        name.startsWith("rate")
          ? "0.01"
          : "1"
      }
      min={type === "number" && name !== "delta" ? 0 : undefined}
      defaultValue={v}
    />
  </label>
);
const pick = (name: string, title: string, values: string[], v?: string) => (
  <label>
    {title}
    <select name={name} required defaultValue={v}>
      {!values.length && <option value="">Create a record first</option>}
      {values.map((s) => (
        <option key={s}>{s}</option>
      ))}
    </select>
  </label>
);
function Lines({ stock, kind }: { stock: Item[]; kind: string }) {
  const [site, choose] = useState(stock[0]?.warehouse || "");
  const [skus, set] = useState([stock[0]?.sku || ""]);
  const items = stock.filter((i) => i.warehouse === site);
  return (
    <>
      <label>
        Warehouse
        <select
          name="warehouse"
          required
          value={site}
          onChange={(e) => {
            choose(e.target.value);
            set([stock.find((i) => i.warehouse === e.target.value)!.sku]);
          }}
        >
          {[...new Set(stock.map((i) => i.warehouse))].map((w) => (
            <option key={w}>{w}</option>
          ))}
        </select>
      </label>
      {skus.map((sku, i) => {
        const item = items.find((r) => r.sku === sku);
        return (
          <div className="line" key={i}>
            <label>
              Product
              <select
                required
                name={"sku" + i}
                value={sku}
                onChange={(e) =>
                  set(skus.map((v, j) => (j === i ? e.target.value : v)))
                }
              >
                {items.map((r) => (
                  <option key={r._id} value={r.sku}>
                    {r.sku} · {r.name} ({available(r)})
                  </option>
                ))}
              </select>
            </label>
            {field("units" + i, "Units", 1, "number")}
            {kind !== "Transfer" && (
              <div key={sku}>
                {field(
                  "rate" + i,
                  "Unit ₹",
                  (kind === "Sale" ? item?.price : item?.cost) || 0,
                  "number",
                )}
              </div>
            )}
          </div>
        );
      })}
      <div className="actions">
        {skus.length < items.length && (
          <button
            type="button"
            onClick={() =>
              set([...skus, items.find((r) => !skus.includes(r.sku))!.sku])
            }
          >
            + Line
          </button>
        )}
        {skus.length > 1 && (
          <button type="button" onClick={() => set(skus.slice(0, -1))}>
            Remove last
          </button>
        )}
      </div>
      {kind !== "Transfer" && (
        <div className="line">
          {field("tax", "GST %", 0, "number")}
          {field("discount", "Discount %", 0, "number")}
        </div>
      )}
    </>
  );
}
function Table({ columns, rows }: { columns: string; rows: ReactNode[][] }) {
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {columns.split("|").map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((v, j) => (
                <td key={j}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p>No records to display</p>}
    </div>
  );
}
async function api(path: string, body?: unknown) {
  const r = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (!r.ok)
    throw Error(
      (await r.json().catch(() => ({}))).error ||
        "Request failed. Please retry.",
    );
  return r.json();
}
function App() {
  const [data, set] = useState<State>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const [tab, go] = useState("Overview"),
    [q, search] = useState(""),
    [site, filter] = useState(""),
    [menu, toggle] = useState(false);
  const [modal, show] = useState<Modal>(),
    [employees, staff] = useState<(Ident & User & { active: boolean })[]>([]),
    [logs, audit] = useState<
      { created: string; event: string; detail: string; actor: string }[]
    >([]);
  const [from, since] = useState(""),
    [until, to] = useState("");
  async function refresh() {
    try {
      const state: State = await api("state");
      set(state);
      if (state.user.role === "Admin") {
        staff(await api("employees"));
        audit(await api("logs"));
      }
    } catch (e) {
      if ((e as Error).message === "Please sign in") {
        set(undefined);
        show(undefined);
        go("Overview");
        staff([]);
        audit([]);
        search("");
        filter("");
        toggle(false);
      } else fail(String(e));
    }
  }
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 30000);
    return () => clearInterval(timer);
  }, []);
  async function run(path: string, body: unknown) {
    if (busy) return;
    wait(true);
    fail("");
    try {
      await api(path, body);
      show(undefined);
      await refresh();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const values: Record<string, string | number> = {};
    for (const el of form.querySelectorAll<HTMLInputElement>("input,select"))
      values[el.name] = el.type === "number" ? Number(el.value) : el.value;
    const lines = [],
      amounts = [];
    for (let i = 0; "sku" + i in values; i++)
      lines.push({
        sku: values["sku" + i],
        units: values["units" + i],
        rate: values["rate" + i],
      });
    for (let i = 0; "received" + i in values; i++)
      amounts.push(values["received" + i]);
    run(modal?.path || "login", { ...values, ...modal?.extra, lines, amounts });
  }
  const logo = (
    <h2>
      <Boxes />
      StockSync
    </h2>
  );
  if (!data)
    return (
      <div className="login">
        <form onSubmit={submit}>
          {logo}
          <h1>Sign in</h1>
          {field("email", "Work email", "", "email")}
          {field("password", "Password", "", "password")}
          <em>{error}</em>
          <button disabled={busy} className="primary">
            Sign in
          </button>
        </form>
      </div>
    );
  const { user, stock, orders, entries, moves } = data;
  const admin = user.role === "Admin",
    manage = admin || user.role === "Manager",
    sales = manage || user.role === "Sales",
    ops = manage || user.role === "Warehouse";
  const nav = [
    ["Overview", LayoutDashboard, true],
    ["Inventory", Package, true],
    ["Warehouses", Warehouse, true],
    ["Suppliers", Truck, manage],
    ["Purchases", ShoppingBag, ops],
    ["Customers", Contact, sales],
    ["Sales", Users, sales],
    ["Transfers", ArrowRightLeft, ops],
    ["Movements", Activity, ops],
    ["Reports", ChartColumn, manage],
    ["Employees", Shield, admin],
    ["Audit log", History, admin],
  ] as const;
  function navigate(name: string) {
    go(name);
    search("");
    filter("");
    toggle(false);
    fail("");
  }
  const names = (kind: string) =>
    entries.filter((e) => e.kind === kind).map((e) => e.name);
  const match = (v: unknown) =>
    JSON.stringify(v).toLowerCase().includes(q.toLowerCase());
  const items = stock.filter(
    (i) => (!site || site === i.warehouse) && match(i),
  );
  const low = items.filter((i) => available(i) <= i.minimum);
  const open = (
    title: string,
    path: string,
    fields: ReactNode,
    extra?: object,
  ) => {
    fail("");
    show({ title, path, fields, extra });
  };
  function product(i?: Item) {
    open(
      i ? "Edit product" : "Add product",
      i ? "inventory/" + i._id + "/edit" : "inventory",
      <>
        {field("name", "Product name", i?.name)}
        {field("category", "Category", i?.category || "General")}
        {!i && (
          <>
            {field("sku", "SKU")}
            {pick("warehouse", "Warehouse", names("Warehouse"), site)}
            {field("quantity", "Opening units", 0, "number")}
          </>
        )}
        {field("minimum", "Minimum units", i?.minimum ?? 10, "number")}
        <div className="line">
          {field("cost", "Unit cost ₹", i?.cost ?? 0, "number")}
          {field("price", "Selling price ₹", i?.price ?? 0, "number")}
        </div>
      </>,
    );
  }
  function documentView(d: Deal) {
    show({
      title:
        (d.kind === "Sale" ? "Sales invoice" : d.kind + " order") +
        " #" +
        d._id.slice(-7),
      fields: (
        <>
          {logo}
          <b>
            {d.partner} · {date(d.createdAt)}
          </b>
          {d.warehouse} · {d.status}
          <Table
            columns="SKU|Units|Rate|Amount"
            rows={d.lines.map((l) => [
              l.sku,
              l.units,
              money(l.rate),
              money(l.units * l.rate),
            ])}
          />
          Discount {d.discount}% · GST {d.tax}%<h2>{money(total(d))}</h2>
          <button onClick={() => window.print()} type="button">
            Print / Save PDF
          </button>
        </>
      ),
    });
  }
  function actions(d: Deal) {
    const s = d.status,
      p = "orders/" + d._id;
    const choices: string[] = [];
    if (s === "Pending" && manage) choices.push("Approve", "Reject");
    if (["Pending", "Approved", "Reserved"].includes(s)) choices.push("Cancel");
    if (s === "Reserved") choices.push("Ship");
    if (s === "Shipped") choices.push("Deliver");
    if (s === "Approved" && d.kind === "Transfer") choices.push("Dispatch");
    else if (["Approved", "Partial", "In transit"].includes(s))
      choices.push("Receive");
    if (
      manage &&
      !d.paid &&
      d.kind !== "Transfer" &&
      ["Completed", "Delivered"].includes(s)
    ) {
      choices.push("Pay");
      if (s === "Delivered") choices.push("Return");
    }
    return (
      <div className="actions">
        {choices.map((action) => (
          <button
            key={action}
            onClick={() =>
              open(
                action + " · " + d.partner,
                p,
                action === "Receive" && d.kind === "Purchase" ? (
                  d.lines.map((l, i) =>
                    field(
                      "received" + i,
                      l.sku + " · received now",
                      l.units - d.received[i],
                      "number",
                    ),
                  )
                ) : (
                  <p>
                    Confirm {action.toLowerCase()} for order #{d._id.slice(-7)}?
                  </p>
                ),
                { action },
              )
            }
          >
            {action}
          </button>
        ))}
        {d.kind !== "Transfer" && (
          <button onClick={() => documentView(d)}>PDF</button>
        )}
      </div>
    );
  }
  const kind = tab.slice(0, -1);
  const party =
    kind === "Transfer"
      ? "Warehouse"
      : kind === "Sale"
        ? "Customer"
        : "Supplier";
  let add: ReactNode, view: ReactNode;
  const plus = (name: string, fn: () => void) => (
    <button className="primary" onClick={fn}>
      <Plus size={17} />
      {name}
    </button>
  );
  const inventory = (list: Item[], full: boolean) => (
    <Table
      columns={
        "Product|Warehouse|Available|Reserved|Minimum|Status" +
        (full ? "|Actions" : "")
      }
      rows={list.map((i) => [
        <>
          <b>{i.name}</b>
          <small>
            {i.sku} · {i.category}
          </small>
        </>,
        i.warehouse,
        available(i),
        i.reserved,
        i.minimum,
        <span className={available(i) > i.minimum ? "ok" : "warn"}>
          {available(i) > i.minimum
            ? "In stock"
            : available(i)
              ? "Low stock"
              : "Out of stock"}
        </span>,
        ...(full
          ? [
              <div className="actions">
                {manage && <button onClick={() => product(i)}>Edit</button>}
                {ops && (
                  <button
                    onClick={() =>
                      open(
                        "Adjust " + i.sku,
                        "inventory/" + i._id + "/adjustments",
                        <>
                          {field("delta", "Units (+ or −)", 0, "number")}
                          {field("reason", "Reason")}
                        </>,
                      )
                    }
                  >
                    Adjust
                  </button>
                )}
                <button
                  aria-label="Barcode"
                  onClick={() =>
                    show({
                      title: i.name,
                      fields: (
                        <>
                          <svg
                            ref={(el) => {
                              if (el) jsbarcode(el, i.sku);
                            }}
                          />
                          <button type="button" onClick={() => window.print()}>
                            Print
                          </button>
                        </>
                      ),
                    })
                  }
                >
                  <Barcode size={16} />
                </button>
              </div>,
            ]
          : []),
      ])}
    />
  );
  const scoped = orders.filter(
    (d) => (!site || site === d.warehouse) && match(d),
  );
  const delivered = scoped.filter(
    (d) =>
      d.status === "Delivered" &&
      d.kind === "Sale" &&
      (tab !== "Reports" ||
        ((!from || new Date(d.createdAt) >= new Date(from)) &&
          (!until || +new Date(d.createdAt) < +new Date(until) + 86400000))),
  );
  const revenue = delivered.reduce((s, d) => s + total(d), 0);
  const units = items.reduce((s, i) => s + i.quantity, 0);
  const metrics = (
    <div className="metrics">
      {[
        [Package, "Units on hand", units],
        [Warehouse, "Stock lines", items.length],
        [Bell, "Restock alerts", low.length],
        manage
          ? [ChartColumn, "Invoiced", money(revenue)]
          : [ShoppingBag, "Orders", scoped.length],
      ].map(([Icon, title, value]) => {
        const Symbol = Icon as typeof Package;
        return (
          <article key={String(title)}>
            <Symbol />
            <div>
              {String(title)}
              <strong>{String(value)}</strong>
            </div>
          </article>
        );
      })}
    </div>
  );
  const bars = (rows: [string, number][]) =>
    rows.map(([name, n]) => (
      <div className="bar" key={name}>
        {name}
        <progress value={n} max={Math.max(1, ...rows.map((r) => r[1]))} />
        <b>{n}</b>
      </div>
    ));
  if (tab === "Overview" || tab === "Reports") {
    const recent = Array.from(
      { length: 7 },
      (_, i) => new Date(Date.now() - (6 - i) * 86400000),
    );
    view = (
      <>
        {tab === "Reports" && (
          <section>
            <label>
              From
              <input
                type="date"
                value={from}
                onChange={(e) => since(e.target.value)}
              />
            </label>
            <label>
              Through
              <input
                type="date"
                value={until}
                onChange={(e) => to(e.target.value)}
              />
            </label>
            <button onClick={() => window.print()}>Print report</button>
          </section>
        )}
        {metrics}
        <div className="charts">
          <article>
            <h3>
              {manage
                ? "Delivered sales · last 7 days"
                : "Orders · last 7 days"}
            </h3>
            <div className="plot">
              {recent.map((day) => {
                const values = recent.map((t) =>
                  (manage ? delivered : scoped)
                    .filter((d) => date(d.createdAt) === date(t))
                    .reduce((s, d) => s + (manage ? total(d) : 1), 0),
                );
                const n = values[recent.indexOf(day)];
                return (
                  <div key={String(day)} title={manage ? money(n) : String(n)}>
                    <i
                      style={{
                        height: Math.max(2, (120 * n) / Math.max(1, ...values)),
                      }}
                    />
                    {date(day).slice(0, 2)}
                  </div>
                );
              })}
            </div>
          </article>
          <article>
            <h3>On hand by warehouse</h3>
            {bars(
              names("Warehouse").map((w) => [
                w,
                items
                  .filter((i) => i.warehouse === w)
                  .reduce((s, i) => s + i.quantity, 0),
              ]),
            )}
          </article>
        </div>
        {tab === "Reports" ? (
          <>
            <h3>
              Current inventory value ·{" "}
              {money(items.reduce((s, i) => s + i.cost * i.quantity, 0))}
            </h3>
            <Table
              columns="Order date|Customer|Warehouse|Invoiced|Payment"
              rows={delivered.map((d) => [
                date(d.createdAt),
                d.partner,
                d.warehouse,
                money(total(d)),
                d.paid ? "Paid" : "Due",
              ])}
            />
          </>
        ) : (
          <>
            <section>
              <h3>Needs restocking</h3>
              <button onClick={() => navigate("Inventory")}>
                View inventory →
              </button>
            </section>
            {inventory(low, false)}
          </>
        )}
      </>
    );
  } else if (tab === "Inventory") {
    if (manage) add = plus("Add product", () => product());
    view = inventory(items, true);
  } else if (["Customer", "Supplier", "Warehouse"].includes(kind)) {
    if (manage || kind === "Customer")
      add = plus("Add " + kind, () =>
        open(
          "Add " + kind,
          "entries",
          <>
            {field("name", "Name")}
            {field("contact", "Contact or address")}
          </>,
          { kind },
        ),
      );
    view = (
      <Table
        columns="Name|Contact or address"
        rows={entries
          .filter((e) => e.kind === kind && match(e))
          .map((e) => [e.name, e.contact])}
      />
    );
  } else if (["Purchase", "Sale", "Transfer"].includes(kind)) {
    if (manage || kind !== "Purchase")
      add = plus("New " + kind, () =>
        open(
          "New " + kind,
          "orders",
          <>
            {pick(
              "partner",
              kind === "Transfer" ? "Destination" : party,
              names(party),
            )}
            <Lines stock={stock} kind={kind} />
          </>,
          { kind },
        ),
      );
    view = (
      <Table
        columns="Order|Partner|From|Items|Status|Total|Actions"
        rows={scoped
          .filter((d) => d.kind === kind)
          .map((d) => [
            <>
              #{d._id.slice(-7)}
              <small>{date(d.createdAt)}</small>
            </>,
            d.partner,
            d.warehouse,
            d.lines.map((l, i) => (
              <div key={l.sku}>
                {l.sku} × {l.units}
                {kind === "Purchase" ? " · " + d.received[i] + " received" : ""}
              </div>
            )),
            d.status,
            kind === "Transfer" ? "—" : money(total(d)) + (d.paid ? " ✓" : ""),
            actions(d),
          ])}
      />
    );
  } else if (tab === "Employees") {
    add = plus("New employee", () =>
      open(
        "New employee",
        "employees",
        <>
          {field("email", "Email", "", "email")}
          {field("password", "Password · 12+ characters", "", "password")}
          {pick("role", "Role", ["Warehouse", "Sales", "Manager", "Admin"])}
        </>,
      ),
    );
    view = (
      <Table
        columns="Email|Role|Status|Access"
        rows={employees
          .filter(match)
          .map((u) => [
            u.email,
            u.role,
            u.active ? "Active" : "Disabled",
            user.email !== u.email && (
              <button
                onClick={() => run("employees/" + u._id, { active: !u.active })}
              >
                {u.active ? "Disable" : "Enable"}
              </button>
            ),
          ])}
      />
    );
  } else if (tab === "Audit log")
    view = (
      <Table
        columns="Time|Account|Action|Details"
        rows={logs
          .filter(match)
          .map((l) => [
            new Date(l.created).toLocaleString(),
            l.actor,
            l.event,
            l.detail,
          ])}
      />
    );
  else
    view = (
      <Table
        columns="Time|SKU|Warehouse|Change|Balance|Reason|By"
        rows={moves
          .filter(match)
          .map((m) => [
            new Date(m.created).toLocaleString(),
            m.sku,
            m.warehouse,
            m.delta,
            m.balance,
            m.reason,
            m.actor,
          ])}
      />
    );
  function alerts() {
    const rows = stock
      .map((i) => {
        const shipped = orders
          .filter(
            (d) =>
              d.kind === "Sale" &&
              d.status === "Delivered" &&
              d.warehouse === i.warehouse &&
              Date.now() - Number(new Date(d.createdAt)) <= 30 * 86400000,
          )
          .flatMap((d) => d.lines)
          .filter((l) => l.sku === i.sku)
          .reduce((s, l) => s + l.units, 0);
        const target = i.minimum + Math.ceil((shipped * 7) / 30);
        return { i, target };
      })
      .filter(({ i, target }) => available(i) <= target);
    show({
      title: "Notifications",
      fields: (
        <>
          <h3>Stock to review</h3>
          <small>
            Target includes minimum stock plus seven days of demand from visible
            delivered orders over the last 30 days.
          </small>
          <Table
            columns="SKU|Location|Free|Target"
            rows={rows.map(({ i, target }) => [
              i.sku,
              i.warehouse,
              available(i),
              target,
            ])}
          />
          <h3>Open orders</h3>
          <Table
            columns="Type|Partner|Status"
            rows={orders
              .filter(
                (d) =>
                  ![
                    "Completed",
                    "Cancelled",
                    "Delivered",
                    "Returned",
                    "Rejected",
                  ].includes(d.status),
              )
              .map((d) => [d.kind, d.partner, d.status])}
          />
        </>
      ),
    });
  }
  function bulk() {
    show({
      title: "Import inventory",
      fields: (
        <>
          <small>
            Choose a CSV with headers name, sku, category, warehouse, quantity,
            minimum, cost, price. Up to 200 new rows. Selecting a file imports
            it immediately.
          </small>
          <input
            type="file"
            accept=".csv"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              if (file.size > 120000) return fail("CSV too large");
              const parsed = Papa.parse<Record<string, string>>(
                await file.text(),
                {
                  header: true,
                  skipEmptyLines: true,
                  transformHeader: (h) => h.trim(),
                },
              );
              if (parsed.errors.length) return fail("Invalid CSV");
              await run(
                "inventory",
                parsed.data.map((r) => ({
                  ...r,
                  quantity: Number(r.quantity),
                  minimum: Number(r.minimum),
                  cost: Number(r.cost),
                  price: Number(r.price),
                })),
              );
            }}
          />
        </>
      ),
    });
  }
  function download() {
    const csv = Papa.unparse<unknown>(
      tab === "Inventory" && manage
        ? items.map(
            ({
              name,
              sku,
              category,
              warehouse,
              quantity,
              minimum,
              cost,
              price,
            }) => ({
              name,
              sku,
              category,
              warehouse,
              quantity,
              minimum,
              cost,
              price,
            }),
          )
        : Array.from(document.querySelectorAll("main tr"), (r) =>
            Array.from(r.children)
              .filter((c) => !c.querySelector("button"))
              .map((c) => c.textContent),
          ),
      { escapeFormulae: true },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = tab + ".csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }
  return (
    <>
      <aside className={menu ? "open" : ""}>
        {logo}
        {nav.map(
          ([name, Icon, visible]) =>
            visible && (
              <button
                key={name}
                className={tab === name ? "active" : ""}
                onClick={() => navigate(name)}
              >
                <Icon size={18} />
                {name}
              </button>
            ),
        )}
        <button
          onClick={() =>
            open(
              "Change password",
              "password",
              <>
                {field("current", "Current password", "", "password")}
                {field(
                  "password",
                  "New password · sign in again",
                  "",
                  "password",
                )}
              </>,
            )
          }
        >
          <Shield size={18} />
          Change password
        </button>
        <button onClick={() => run("logout", {})}>
          <LogOut size={18} />
          Sign out
        </button>
      </aside>
      <main>
        <header>
          <button className="mobile" onClick={() => toggle(!menu)}>
            <Menu />
          </button>
          <label className="search">
            <Search size={17} />
            <input
              placeholder="Search this view"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <button title="Refresh" onClick={refresh}>
            <RefreshCw size={17} />
          </button>
          <button title="Restock alerts" onClick={alerts}>
            <Bell size={17} />
            {stock.filter((i) => available(i) <= i.minimum).length}
          </button>
          <b>
            {user.email}
            <small>{user.role}</small>
          </b>
        </header>
        <section>
          <h1>{tab}</h1>
          {["Overview", "Inventory", "Reports"].includes(tab) && (
            <select value={site} onChange={(e) => filter(e.target.value)}>
              <option value="">All warehouses</option>
              {names("Warehouse").map((w) => (
                <option key={w}>{w}</option>
              ))}
            </select>
          )}
          <button onClick={download}>
            <Download size={16} />
            CSV
          </button>
          {tab === "Inventory" && manage && (
            <button onClick={bulk}>Import CSV</button>
          )}
          {add}
        </section>
        {!modal && <em>{error}</em>}
        {view}
      </main>
      {modal && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={() => show(undefined)}
        >
          <form onSubmit={submit}>
            <section>
              <h2>{modal.title}</h2>
              <button
                type="button"
                onClick={() => {
                  show(undefined);
                  fail("");
                }}
              >
                <X size={18} />
              </button>
            </section>
            {modal.fields}
            <em>{error}</em>
            {modal.path && (
              <button className="primary" disabled={busy}>
                Save
              </button>
            )}
          </form>
        </dialog>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
