import { test, expect } from "@playwright/test";
test("mobile order drawer, theme, alert and financial tools", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByText("Explore Demo", { exact: true }).click();
  await page.getByRole("button", { name: "Quick trade" }).click();
  const canvas = await page.locator(".price canvas").first().elementHandle();
  const before = await page
    .locator("header")
    .getByText(/Open ·/)
    .innerText();
  await expect(page.locator("header")).not.toContainText(before, {
    timeout: 12000,
  });
  expect(await canvas.evaluate((el) => el.isConnected)).toBe(true);
  await page.getByRole("button", { name: "Trade NILA" }).click();
  const drawer = page.getByRole("dialog", { name: "Paper order", exact: true });
  await drawer.getByRole("button", { name: "Review order" }).click();
  await page.getByRole("button", { name: "Confirm paper order" }).click();
  await expect(
    page.getByRole("dialog", { name: "Confirm paper order" }),
  ).toHaveCount(0);
  await drawer.getByRole("button", { name: "Close" }).click();
  await page.getByTitle("Toggle theme").click();
  await expect(page.locator("html")).toHaveClass("light");
  for (const path of [
    "markets",
    "watchlist",
    "portfolio",
    "holdings",
    "positions",
    "orders",
    "trade-history",
    "funds",
    "market-replay",
    "strategy-backtesting",
    "trading-journal",
    "analytics",
    "risk-calculator",
    "trading-challenges",
    "leaderboard",
    "notifications",
    "settings",
    "help",
  ]) {
    await page.getByRole("button", { name: "Navigation", exact: true }).click();
    await page.locator('aside a[href="/app/' + path + '"]').click();
    await expect(page).toHaveURL(new RegExp("/app/" + path + "$"));
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    if (path === "notifications") {
      await page.getByLabel("Price (₹)").fill("100");
      await page.getByRole("button", { name: "Create alert" }).click();
      await expect(page.getByText(/NILA ABOVE 100/)).toBeVisible();
    }
    if (path === "analytics")
      await expect(page.getByText("Trading calendar")).toBeVisible();
    if (path === "risk-calculator")
      await expect(page.getByText("Potential profit")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      path,
    ).toBeLessThanOrEqual(390);
  }
  expect(errors).toEqual([]);
});
