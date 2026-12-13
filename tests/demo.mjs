import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
});
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(5000);
  p.on("pageerror", (e) => console.error(e));
  await p.goto("http://127.0.0.1:3000");
  const button = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.fill("[name=email]", "admin@stocksync.test");
  await p.fill("[name=password]", "Inventory2026!");
  await button("Sign in");
  await button("Sales");
  await button("New Sale");
  await button("Save");
  await p.getByText("Reserved", { exact: true }).first().waitFor();
  const balances = async () =>
    (await (await p.request.get("http://127.0.0.1:3000/api/state")).json())
      .stock[0];
  assert.equal((await balances()).reserved, 1);
  await button("Ship");
  await button("Save");
  await p.getByText("Shipped", { exact: true }).first().waitFor();
  assert.equal((await balances()).reserved, 0);
  assert.equal((await balances()).quantity, 7);
  await button("Deliver");
  await button("Save");
  await p.locator("dialog").waitFor({ state: "hidden" });
  for (const tab of [
    "Inventory",
    "Reports",
    "Transfers",
    "Movements",
    "Employees",
    "Audit log",
    "Overview",
  ]) {
    await button(tab);
    await p.getByRole("heading", { name: tab, exact: true }).waitFor();
  }
  await p.setViewportSize({ width: 390, height: 844 });
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  console.log("Browser checks passed");
} finally {
  await browser.close();
}
