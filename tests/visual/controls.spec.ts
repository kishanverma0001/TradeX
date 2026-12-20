import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import "dotenv/config";
test("admin creation forms, password change, participation, leaderboard and challenge closure", async ({
  page,
  baseURL,
}) => {
  const url = new URL(
    process.env.TEST_DATABASE_URL || process.env.DATABASE_URL!,
  );
  if (!url.pathname.endsWith("_test")) url.pathname += "_test";
  const db = new PrismaClient({ datasourceUrl: url.href });
  const suffix = randomUUID().slice(0, 10);
  const password = "Test-local-" + suffix;
  const email = "review-" + suffix + "@example.test";
  const reply = await page.request.post("/api/v1/auth/register", {
    headers: { Origin: baseURL!, "X-TradeX": "1" },
    data: {
      email,
      password,
      name: "QA Review",
      confirm: password,
      terms: true,
    },
  });
  expect(reply.status()).toBe(201);
  const { id } = await (await page.request.get("/api/v1/auth/me")).json();
  expect(id).toEqual(expect.any(String));
  const where = { id, email };
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  try {
    await page.goto("/app/settings");
    await page.getByLabel("Current password").fill(password);
    await page.getByLabel("New password").fill(password + "-changed");
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(page.getByText("Password changed")).toBeVisible();
    // Limit fixture privileges to this test's new account.
    await db.user.update({ where, data: { role: "ADMIN", verified: true } });
    await page.goto("/app/admin-panel");
    const names = ["Scenario ", "Event ", "Contest "].map((s) => s + suffix);
    for (const [i, heading] of [
      "Create scenario",
      "Create market event",
      "Create challenge",
    ].entries()) {
      const form = page.locator("form").filter({ hasText: heading });
      await form.getByLabel("Name").fill(names[i]);
      if (i === 1) await form.locator("[name=impact]").fill("0");
      if (i === 2)
        await form
          .getByLabel("Challenge scenario")
          .selectOption({ label: names[0] });
      const result = page.waitForResponse(
        (r) =>
          r.request().method() === "POST" && r.url().includes("/api/v1/admin/"),
      );
      await form.getByRole("button", { name: "Create", exact: true }).click();
      expect((await result).status()).toBe(200);
    }
    for (const name of [
      "Audit history",
      "Requests",
      "Application errors",
      "Events",
    ]) {
      const summary = page.locator("summary").filter({ hasText: name });
      await summary.click();
      await expect(summary.locator("..").locator("pre")).toBeVisible();
    }
    const nav = async (name: string) => {
      await page
        .locator("aside")
        .getByRole("link", { name, exact: true })
        .click();
      await expect(page.locator("h1")).toHaveText(name);
    };
    await nav("Trading Challenges");
    const row = page.getByRole("row").filter({ hasText: names[2] });
    await row.getByText("Join & publish rank").click();
    await row.getByText(names[2]).click();
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByRole("cell", { name: "QA Review" })).toBeVisible();
    await row.getByText("Open", { exact: true }).click();
    await expect(
      page.getByText("Competition clock · server controlled"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Review order" }),
    ).toBeDisabled();
    await nav("Admin Panel");
    const close = page.getByRole("button", { name: "Close " + names[2] });
    page.once("dialog", (d) => d.accept());
    await close.click();
    await expect(close).toHaveCount(0);
    await expect(page.locator(".clock")).toContainText("Closed");
    expect(errors).toEqual([]);
  } finally {
    await db.user.update({ where, data: { role: "USER" } });
    await db.session.deleteMany({ where: { userId: id } });
    await db.$disconnect();
  }
});
test("replay controls, account reset, risk validation and session switching", async ({
  page: p,
}) => {
  p.setDefaultTimeout(10000);
  await p.goto("/");
  await p.getByText("Explore Demo", { exact: true }).click();
  const go = (name: string) =>
    p.locator("aside").getByRole("link", { name, exact: true }).click();
  const button = (name: string) => p.getByRole("button", { name, exact: true });
  await go("Risk Calculator");
  await p.getByLabel("Stop-loss (₹)", { exact: true }).fill("101");
  await expect(p.getByText(/Use a stop below/)).toBeVisible();
  await p.getByLabel("Stop-loss (₹)", { exact: true }).fill("95");
  await expect(p.getByText("Potential profit")).toBeVisible();
  await go("Market Replay");
  await p
    .getByRole("combobox", { name: "Scenario", exact: true })
    .selectOption({ label: "Bullish" });
  await button("Start replay").click();
  await expect(button("Restart replay")).toBeVisible();
  const session = p.getByLabel("Active session");
  const first = await session.inputValue();
  await p.getByLabel("Playback speed").selectOption("5");
  await expect(p.getByLabel("Playback speed")).toHaveValue("5");
  await button("Play").click();
  await button("Pause").click();
  await button("Restart replay").click();
  await expect(session).not.toHaveValue(first);
  await expect(
    p.getByRole("heading", { name: /Replay · .*09:15/ }),
  ).toBeVisible();
  await button("Reset practice account").click();
  await button("Confirm reset").click();
  await expect(button("Restart replay")).toHaveCount(0);
  await button("Start pre-market").click();
  await expect(p.locator(".clock")).toContainText("Pre-market");
  await session.selectOption(first);
  await expect(button("Restart replay")).toBeVisible();
  await button("Open terminal").click();
  await expect(p.locator("h1")).toHaveText("Trading Terminal");
});
