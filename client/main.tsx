import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Boxes,
  Plus,
  Package,
  Warehouse,
  TriangleAlert,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { warehouses, type Item } from "../inventory.js";
import "./style.css";

async function request(path = "", body?: unknown) {
  const response = await fetch(
    "/api/inventory" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}
const status = (row: Item) =>
  row.quantity === 0
    ? "Out of stock"
    : row.quantity <= row.minimum
      ? "Low stock"
      : "In stock";
function App() {
  const [items, setItems] = useState<Item[]>([]);
  const [site, setSite] = useState("");
  const [query, setQuery] = useState("");
  const [modal, open] = useState<Item | "new" | null>(null);
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    request()
      .then(setItems)
      .catch(() => fail("Unable to load inventory. Check the API and refresh."))
      .finally(() => setBusy(false));
  }, []);
  const scoped = items.filter((i) => !site || i.warehouse === site);
  const rows = scoped.filter((i) =>
    (i.name + " " + i.sku).toLowerCase().includes(query.trim().toLowerCase()),
  );
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!modal || busy) return;
    const values = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    try {
      const result: Item =
        modal === "new"
          ? await request("", {
              ...values,
              quantity: Number(values.quantity),
              minimum: Number(values.minimum),
            })
          : await request("/" + modal._id + "/adjustments", {
              delta: Number(values.delta),
            });
      setItems((prev) => [result, ...prev.filter((i) => i._id !== result._id)]);
      if (modal === "new") {
        setQuery("");
        if (site) setSite(result.warehouse);
      }
      open(null);
    } catch (err) {
      fail(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <header>
        <nav>
          <b>
            <Boxes />
            StockSync
          </b>
          <span>Inventory</span>
        </nav>
      </header>
      <main>
        <section>
          <h1>Inventory overview</h1>
          <button disabled={busy || !!error} onClick={() => open("new")}>
            <Plus size={18} />
            Add product
          </button>
        </section>
        <div className="metrics">
          {[
            {
              icon: Package,
              label: "Unique SKUs",
              value: new Set(scoped.map((i) => i.sku)).size,
            },
            {
              icon: Warehouse,
              label: "Units on hand",
              value: scoped.reduce((n, i) => n + i.quantity, 0),
            },
            {
              icon: TriangleAlert,
              label: "Locations to restock",
              value: scoped.filter((i) => i.quantity <= i.minimum).length,
            },
          ].map(({ icon: Icon, label, value }) => (
            <article key={label}>
              <Icon />
              <div>
                {label}
                <strong>{value.toLocaleString("en-IN")}</strong>
              </div>
            </article>
          ))}
        </div>
        <div className="panel">
          <section>
            <label className="search">
              <Search size={18} />
              <input
                aria-label="Search inventory"
                placeholder="Search product or SKU"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <select
              aria-label="Warehouse filter"
              value={site}
              onChange={(e) => setSite(e.target.value)}
            >
              <option value="">All warehouses</option>
              {warehouses.map((w) => (
                <option key={w}>{w}</option>
              ))}
            </select>
          </section>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "Product",
                    "Warehouse",
                    "On hand",
                    "Minimum",
                    "Status",
                    "Action",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((i) => (
                  <tr key={i._id}>
                    <td>
                      <b>{i.name}</b>
                      <small>{i.sku}</small>
                    </td>
                    <td>{i.warehouse}</td>
                    <td>{i.quantity}</td>
                    <td>{i.minimum}</td>
                    <td>
                      <span className={"pill " + status(i).split(" ")[0]}>
                        {status(i)}
                      </span>
                    </td>
                    <td>
                      <button className="ghost" onClick={() => open(i)}>
                        <SlidersHorizontal size={15} />
                        Adjust
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!rows.length && (
            <p>
              {error && !modal
                ? error
                : busy
                  ? "Loading…"
                  : items.length
                    ? "No matching products"
                    : "Add your first product to start tracking stock."}
            </p>
          )}
        </div>
      </main>
      {modal && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) {
              open(null);
              fail("");
            }
          }}
        >
          <form onSubmit={save}>
            <h2>{modal === "new" ? "Add product" : "Adjust stock"}</h2>
            {modal === "new" ? (
              <>
                <label>
                  Product name
                  <input name="name" required maxLength={80} />
                </label>
                <label>
                  SKU
                  <input
                    name="sku"
                    pattern="[a-zA-Z0-9_\-]{1,32}"
                    required
                    placeholder="ELE-001"
                  />
                </label>
                <label>
                  Warehouse
                  <select name="warehouse" defaultValue={site || warehouses[0]}>
                    {warehouses.map((w) => (
                      <option key={w}>{w}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Opening quantity
                  <input
                    name="quantity"
                    type="number"
                    required
                    min="0"
                    max="1000000"
                  />
                </label>
                <label>
                  Minimum stock
                  <input
                    name="minimum"
                    type="number"
                    required
                    min="0"
                    max="1000000"
                  />
                </label>
              </>
            ) : (
              <>
                <b>
                  {modal.name} · {modal.warehouse} · {modal.quantity} units
                </b>
                <label>
                  Units to add or remove
                  <input
                    name="delta"
                    type="number"
                    required
                    placeholder="10 or -5"
                  />
                </label>
              </>
            )}
            {error && <div role="alert">{error}</div>}
            <section>
              <button
                disabled={busy}
                type="button"
                className="ghost"
                onClick={() => {
                  open(null);
                  fail("");
                }}
              >
                Cancel
              </button>
              <button disabled={busy}>Save</button>
            </section>
          </form>
        </dialog>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
