import { test, expect } from "@playwright/test";
test("desktop, tablet and mobile layouts", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const [width, height] of [
    [1440, 960],
    [820, 1100],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.locator("canvas").first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator(".hero>div").first()).toHaveCSS("opacity", "1");
    await page.screenshot({ path: "docs/screenshots/home-" + width + ".png" });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await page.getByRole("button", { name: "Losers", exact: true }).click();
  await expect(page.locator(".sample-line .down").first()).toBeVisible();
  await page.getByText("Explore Demo", { exact: true }).click();
  await expect(page.getByText("Portfolio performance")).toBeVisible();
  await expect(page.getByText(/^Open ·/)).toBeVisible();
  await expect(page.locator(".index-key")).toContainText("SIM 50");
  await page.getByRole("button", { name: "Show equity in rupees" }).click();
  await expect(page.getByText("Equity · INR")).toBeVisible();
  await page.getByRole("button", { name: "Compare against SIM 50" }).click();
  for (const [width, height] of [
    [390, 844],
    [820, 1100],
    [1440, 960],
  ]) {
    await page.setViewportSize({ width, height });
    for (const name of ["dashboard", "trading-terminal"]) {
      await page.goto("/app/" + name);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      if (name !== "dashboard")
        await expect(page.locator("canvas").first()).toBeVisible();
      await page.screenshot({
        path: "docs/screenshots/" + name + "-" + width + ".png",
      });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
  }
  expect(errors).toEqual([]);
});
test("registered trading workflow", async ({ page }) => {
  const email = "test" + Date.now() + "@example.test";
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).first().click();
  const link = (name: string) =>
    page.getByRole("link", { name, exact: true }).first().click();
  const input = (name: string, value: string) =>
    page.getByLabel(name, { exact: true }).first().fill(value);
  await page.goto("/register");
  await input("Full name", "TradeX QA");
  await input("Email address", email);
  await input("Password", "PaperTrader-2026");
  await input("Confirm password", "PaperTrader-2026");
  await page.getByRole("checkbox").check();
  await click("Register");
  await expect(page.getByText("Portfolio performance")).toBeVisible();
  await click("Logout");
  await link("Login");
  await input("Email address", email);
  await input("Password", "PaperTrader-2026");
  await click("Login");
  await input("Search stocks", "SUTRA");
  await page.getByText("SUTRA · Sutra Apparel", { exact: true }).click();
  await click("Pause");
  await page.getByPlaceholder("Find and add stocks").fill("SUTRA");
  await click("+ SUTRA");
  await expect(page.locator(".watch strong").getByText("SUTRA")).toBeVisible();
  await input("Quantity", "10");
  await click("Review order");
  await click("Confirm paper order");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await link("Holdings");
  await expect(
    page.getByRole("cell", { name: "10", exact: true }).first(),
  ).toBeVisible();
  await click("SELL");
  await input("Quantity", "4");
  await click("Review order");
  await click("Confirm paper order");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await link("Holdings");
  await expect(
    page.getByRole("cell", { name: "6", exact: true }).first(),
  ).toBeVisible();
  await link("Funds");
  await expect(page.getByText("OPENING", { exact: true })).toBeVisible();
  await expect(page.getByText("Realised", { exact: true })).toBeVisible();
  await link("Trading Journal");
  await click("New entry");
  await input("Notes", "Reviewed my plan");
  await input("Strategy", "Test setup");
  await click("Save entry");
  await expect(page.getByText("Reviewed my plan")).toBeVisible();
  await page
    .getByLabel("Filter by strategy")
    .selectOption({ label: "Test setup" });
  await expect(page.getByRole("button", { name: "Edit entry" })).toHaveCount(1);
  await link("Strategy Backtesting");
  await input("Strategy name", "First plan");
  await input("Position size", "12");
  await click("Save strategy");
  await expect(
    page.getByRole("button", { name: "Update strategy" }),
  ).toBeVisible();
  await page.reload();
  await page.getByLabel("Saved strategy").selectOption({ label: "First plan" });
  await expect(page.getByLabel("Position size")).toHaveValue("12");
  await click("Run backtest");
  await expect(page.getByText("Final capital")).toBeVisible();
  await link("Market Replay");
  await page.getByLabel("Available session").selectOption({ index: 1 });
  await click("Start replay");
  await expect(
    page.getByRole("heading", { name: /Replay · .*Session B/ }),
  ).toBeVisible();
  await expect(page.locator("canvas").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: /Replay ·/ })).toBeVisible();
  await click("Next candle");
  await expect(page.getByRole("heading", { name: /09:16/ })).toBeVisible();
  await click("Logout");
  await expect(page.getByText("Explore Demo", { exact: true })).toBeVisible();
  await expect(page).toHaveURL("/");
  expect((await page.request.get("/api/v1/auth/me")).status()).toBe(401);
});
test("terminal controls, keyboard ordering and expiry of a reviewed quote", async ({
  page,
  baseURL,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByText("Explore Demo", { exact: true }).click();
  await page
    .getByRole("link", { name: "Trading Terminal", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("button", { name: "Move NILA up" }).press("Enter");
  await expect(page.locator(".quote strong").nth(2)).toHaveText("NILA");
  await page.getByText("Indicators · 0 active").click();
  for (const name of ["RSI", "MACD", "VWAP", "Bollinger", "SMA", "EMA"]) {
    await page.getByRole("checkbox", { name, exact: true }).check();
  }
  await page.getByRole("button", { name: "5m", exact: true }).click();
  await page.getByRole("button", { name: "Line", exact: true }).click();
  await expect(page.locator(".price canvas").first()).toBeVisible();
  await page.getByLabel("Order type").selectOption("LIMIT");
  await page.getByLabel("Limit price").fill("1100.001");
  const review = page.getByRole("button", { name: "Review order" });
  await expect(review).toBeDisabled();
  await page.getByLabel("Limit price").fill("1100");
  await review.click();
  await expect(page.getByRole("dialog")).toContainText("Limit ₹1,100.00");
  const run = (await (await page.request.get("/api/v1/runs")).json())[0];
  for (let i = 0; i < 3; i++) {
    const reply = await page.request.post(
      "/api/v1/runs/" + run.id + "/control",
      {
        data: { action: "step" },
        headers: { Origin: baseURL!, "X-TradeX": "1" },
      },
    );
    expect(reply.ok()).toBe(true);
  }
  await expect(
    page.getByRole("button", { name: "Confirm paper order" }),
  ).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(errors).toEqual([]);
});
