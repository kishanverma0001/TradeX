import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { money } from "../../packages/shared/index.ts";

const click = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true }).click({ timeout: 8000 });
const go = async (p: Page, name: string) => {
  await p.locator("aside").getByRole("link", { name, exact: true }).click();
  await expect(p.locator("h1")).toHaveText(name);
};
async function demo(p: Page) {
  await p.goto("/");
  await p.getByText("Explore Demo", { exact: true }).click();
  await expect(p.locator("h1")).toHaveText("Dashboard");
}
async function csv(p: Page, button: string) {
  const done = p.waitForEvent("download");
  await click(p, button);
  return readFile(await (await done).path(), "utf8");
}
test("preview, navigation anchors, account forms and recovery navigation", async ({
  page: p,
}) => {
  await p.goto("/");
  await p.getByLabel("Preview stock").selectOption("KAVERI");
  await expect(p.locator(".preview")).toContainText("Kaveri Solar");
  await click(p, "15m");
  await click(p, "Toggle chart type");
  await click(p, "Expand chart");
  await expect(p.locator("dialog canvas").first()).toBeVisible();
  await p.keyboard.press("Escape");
  for (const name of [
    "Features",
    "How It Works",
    "Trading Simulator",
    "FAQ",
    "Home",
  ]) {
    await p
      .getByRole("navigation")
      .getByRole("link", { name, exact: true })
      .click();
    await expect(p.locator(":target")).toHaveCount(1);
  }
  await p.getByRole("link", { name: "Get Started Free" }).click();
  await click(p, "simulation terms");
  await p.keyboard.press("Escape");
  await p.getByLabel("Full name").fill("Quality review");
  await p
    .getByLabel("Email address")
    .fill("qa-" + Date.now() + "@example.test");
  await p.getByLabel("Password", { exact: true }).fill("TestAccount999");
  await click(p, "Show or hide password");
  await expect(p.getByLabel("Password", { exact: true })).toHaveAttribute(
    "type",
    "text",
  );
  await p.getByLabel("Confirm password").fill("Mismatch1234");
  await p.getByRole("checkbox").check();
  await click(p, "Register");
  await expect(p.getByRole("alert")).toContainText("Passwords must match");
  await p.getByRole("link", { name: "Back to login" }).click();
  await expect(p.getByLabel("Password", { exact: true })).toHaveValue("");
  await p.getByText("Forgot password?").click();
  await expect(
    p.getByRole("heading", { name: "Recover your account" }),
  ).toBeVisible();
  await p
    .getByLabel("Email address")
    .fill("unknown-" + Date.now() + "@example.test");
  await click(p, "Send reset link");
  await expect(p.getByText(/check your inbox/i)).toBeVisible();
  await p.getByRole("link", { name: "Back to login" }).click();
  await expect(p.getByLabel("Email address")).toBeVisible();
});
test("watchlists, settings, keyboard search, profile and notification menus", async ({
  page: p,
}) => {
  await demo(p);
  await p.getByTitle("Collapse", { exact: true }).click();
  await p.getByTitle("Expand", { exact: true }).click();
  await go(p, "Watchlist");
  for (const [control, value] of [
    ["New watchlist", "New list"],
    ["Rename watchlist", "Edited list"],
  ]) {
    await p.getByTitle(control).click();
    await p.getByRole("dialog").getByLabel("Name").fill(value);
    await click(p, "Save");
    await expect(p.getByRole("dialog")).toHaveCount(0);
    await expect(p.locator(".watch option:checked")).toHaveText(value);
  }
  await p.getByPlaceholder("Find and add stocks").fill("NILA");
  await click(p, "+ NILA");
  await click(p, "Remove NILA");
  await expect(p.getByText("Add a stock to start watching")).toBeVisible();
  await go(p, "Markets");
  await p.getByPlaceholder("Filter by stock or sector").fill("KAVERI");
  await p.getByTitle("Watch KAVERI").click();
  await expect(p.getByTitle("Remove KAVERI")).toBeVisible();
  await click(p, "Profile");
  await p.getByText(/Demo Trader · Settings/).click();
  await p.getByLabel("Display name").fill("QA Demo");
  await click(p, "Save profile");
  await expect(p.locator(".avatar b")).toHaveText("QD");
  await p.getByLabel("In-app notifications").uncheck();
  await expect(p.getByLabel("In-app notifications")).toBeEnabled();
  await p.reload();
  await expect(p.getByLabel("In-app notifications")).not.toBeChecked();
  await p.locator("button[title=Notifications]").click();
  await p.getByText(/All notifications/).click();
  await click(p, "Mark all as read");
  await p.keyboard.press("Control+k");
  const input = p.getByLabel("Search stocks");
  await expect(input).toBeFocused();
  await input.fill("no-symbol");
  await expect(p.getByText("No matching stocks")).toBeVisible();
  await input.fill("NEER");
  await p.locator(".search .pop button").first().click();
  await expect(p.locator(".ticket-symbol")).toContainText("NEER");
});
test("pending order, cancellation, price improvement, fee preview, partial sale and holdings export", async ({
  page: p,
}) => {
  await demo(p);
  await click(p, "Quick trade");
  await click(p, "Pause");
  await expect(p.locator(".clock")).toContainText("Paused");
  const base =
    "/api/v1/runs/" +
    (await (await p.request.get("/api/v1/runs")).json())[0].id;
  const snapshot = async () => (await p.request.get(base + "/snapshot")).json();
  const before = await snapshot(),
    q = before.stocks.find((v: any) => v.symbol === "NILA");
  const cost = (price: number, qty: number) =>
    price * qty +
    before.rates.reduce(
      (acc: number, bps: number) =>
        acc + Math.round((price * qty * bps) / 10000),
      0,
    );
  await p.getByTitle("Increase").click();
  await p.getByTitle("Decrease").click();
  await p.getByLabel("Quantity").fill("3");
  await p.getByLabel("Order type").selectOption("LIMIT");
  await p.getByLabel("Limit price").fill(String((q.close - q.tick) / 100));
  async function place() {
    await click(p, "Review order");
    await click(p, "Confirm paper order");
    await expect(p.getByRole("dialog")).toHaveCount(0);
  }
  await place();
  expect((await snapshot()).wallet.reserved).toBe(cost(q.close - q.tick, 3));
  await go(p, "Orders");
  await click(p, "Cancel");
  await expect(p.getByRole("cell", { name: "CANCELLED" })).toBeVisible();
  expect((await snapshot()).wallet.reserved).toBe(0);
  await go(p, "Trading Terminal");
  await p.getByLabel("Quantity").fill("3");
  await p.getByLabel("Order type").selectOption("LIMIT");
  await p.getByLabel("Limit price").fill(String(q.upper / 100));
  await expect(p.locator(".ticket .costs").last()).toContainText(
    money(cost(q.close, 3)),
  );
  await place();
  await go(p, "Holdings");
  const data = await csv(p, "Export CSV");
  expect(data).toContain('"NILA"');
  expect(data).toContain(money(cost(q.close, 3)));
  await click(p, "SELL");
  await p.getByLabel("Order type").selectOption("STOP");
  await p.getByLabel("Trigger price").fill(String(q.upper / 100));
  await place();
  const after = await snapshot();
  expect(after.holdings[0].qty).toBe(2);
  expect(after.wallet.cash + after.invested).toBe(
    before.equity + after.wallet.realised,
  );
  expect(after.equity).toBe(before.equity - after.wallet.charges);
  expect(after.ledger).toHaveLength(3);
});
test("strategy lifecycle, reload and CSV column order", async ({ page: p }) => {
  await demo(p);
  await go(p, "Strategy Backtesting");
  await p.getByLabel("Strategy name").fill("QA rules");
  await click(p, "Save strategy");
  await p.getByLabel("Position size").fill("7");
  await click(p, "Update strategy");
  await click(p, "Run backtest");
  await expect(p.getByText("Final capital")).toBeVisible();
  await p.reload();
  await click(p, "Load");
  await expect(p.getByText("Final capital")).toBeVisible();
  const data = await csv(p, "Export results");
  const row = data.split("\r\n")[3];
  expect(row).toMatch(/^"2026-.*","(BUY|SELL)","\d+","7","\d+","-?\d+"$/);
  await p.getByLabel("Saved strategy").selectOption({ label: "QA rules" });
  p.once("dialog", (d) => d.accept());
  await click(p, "Delete strategy");
  await expect(p.getByRole("button", { name: "Update strategy" })).toHaveCount(
    0,
  );
});
test("retry interrupted chart and analytics queries, journal validation, edit and delete", async ({
  page: p,
}) => {
  await demo(p);
  await go(p, "Trading Terminal");
  await click(p, "Pause");
  await expect(p.locator(".clock")).toContainText("Paused");
  const chart = "**/candles?**interval=5";
  await p.route(chart, (r) => r.abort());
  await click(p, "5m");
  await expect(p.getByRole("alert")).toContainText("Chart could not be loaded");
  await p.unroute(chart);
  await click(p, "Retry");
  await expect(p.locator(".price canvas").first()).toBeVisible();
  await p.route("**/analytics", (r) => r.abort());
  await go(p, "Analytics");
  await expect(p.getByRole("alert")).toContainText(
    "Analytics could not be loaded",
  );
  await p.unroute("**/analytics");
  await click(p, "Retry");
  await expect(p.getByText("Trading calendar")).toBeVisible();
  await go(p, "Trading Journal");
  await click(p, "New entry");
  await p.getByLabel("Notes", { exact: true }).fill("My entry");
  await p.getByLabel("Rating (1–5)").fill("6");
  await click(p, "Save entry");
  await expect(p.locator("dialog [role=alert]")).toContainText(
    "Invalid rating",
  );
  await p.getByLabel("Rating (1–5)").fill("4");
  await click(p, "Save entry");
  await expect(p.getByText("My entry")).toBeVisible();
  await click(p, "Edit entry");
  await p.getByLabel("Notes", { exact: true }).fill("Edited");
  await click(p, "Save entry");
  await expect(p.getByText("Edited")).toBeVisible();
  await click(p, "Edit entry");
  p.once("dialog", (d) => d.accept());
  await click(p, "Delete entry");
  await expect(
    p.getByText("No matching entries.", { exact: false }),
  ).toBeVisible();
});
