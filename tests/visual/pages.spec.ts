import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { routes, pathFor } from "../../packages/shared/index.ts";
import "dotenv/config";
test("inspect all public and workspace pages", async ({ page, baseURL }) => {
  const url = new URL(
    process.env.TEST_DATABASE_URL || process.env.DATABASE_URL!,
  );
  if (!url.pathname.endsWith("_test")) url.pathname += "_test";
  const db = new PrismaClient({ datasourceUrl: url.href });
  const get = async (p: string) =>
    (await page.request.get("/api/v1" + p)).json();
  const post = async (p: string, data = {}) => {
    const reply = await page.request.post("/api/v1" + p, {
      data,
      headers: {
        Origin: baseURL!,
        "X-TradeX": "1",
        "Idempotency-Key": randomUUID(),
      },
    });
    expect(reply.ok(), p + " " + reply.status()).toBe(true);
  };
  const issues: string[] = [];
  page.on("pageerror", (e) => issues.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") issues.push(m.text().slice(0, 160));
  });
  page.on("response", (r) => {
    if (r.status() >= 400)
      issues.push(r.status() + " " + new URL(r.url()).pathname);
  });
  const routesChecked = new Set<string>();
  const validPaths = new Set([
    "/",
    "/login",
    "/register",
    "/forgot",
    "/reset",
    "/verify",
    ...routes.map(pathFor),
  ]);
  async function capture(name: string, fullPage = true) {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(250);
    const w = page.viewportSize()!.width;
    if (
      await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      )
    )
      issues.push(name + " overflow at " + w);
    const inspection = await page.evaluate(() => {
      const visible = (e: Element) => e.getClientRects().length > 0;
      const links = Array.from(document.links).filter(
        (a) => a.origin === location.origin && visible(a),
      );
      return {
        paths: links.map((a) => a.pathname),
        anchors: links
          .filter(
            (a) =>
              a.hash &&
              a.pathname === location.pathname &&
              !document.getElementById(a.hash.slice(1)),
          )
          .map((a) => a.hash),
        buttons: Array.from(document.querySelectorAll("button"))
          .filter(
            (b) =>
              visible(b) &&
              !b.disabled &&
              !b.textContent?.trim() &&
              !b.title &&
              !b.getAttribute("aria-label") &&
              !b.getAttribute("aria-labelledby"),
          )
          .map((b) => b.outerHTML.slice(0, 90)),
        error:
          !!document.querySelector(".workspace [role=alert]") ||
          document.body.textContent?.includes("couldn’t display this page"),
      };
    });
    for (const p of new Set(inspection.paths)) {
      if (p === "/charts-license.txt") {
        const license = await page.request.get(p);
        expect(license.ok()).toBe(true);
        expect(await license.text()).toContain("Apache License");
      } else if (!validPaths.has(p)) issues.push(name + " link " + p);
    }
    for (const a of inspection.anchors) issues.push(name + " anchor " + a);
    for (const b of inspection.buttons) issues.push(name + " unnamed " + b);
    if (inspection.error) issues.push(name + " error state");
    routesChecked.add(new URL(page.url()).pathname + " " + w);
    await page.screenshot({
      path: ".data/review/" + w + "-" + name + ".png",
      fullPage,
      animations: "disabled",
    });
  }
  await post("/auth/guest");
  const { id } = await get("/auth/me"),
    root = "/runs/" + (await get("/runs"))[0].id;
  await post(root + "/control", { action: "pause" });
  for (const [symbol, qty, side, product] of [
    ["NILA", 36, "BUY", "DELIVERY"],
    ["KAVERI", 64, "BUY", "DELIVERY"],
    ["NEER", 8, "BUY", "INTRADAY"],
    ["NILA", 6, "SELL", "DELIVERY"],
  ]) {
    await post(root + "/orders", {
      symbol,
      qty,
      side,
      product,
      type: "MARKET",
      seq: (await get(root)).seq,
    });
    for (let i = 0; i < 3; i++)
      await post(root + "/control", { action: "step" });
  }
  expect(id).toEqual(expect.any(String));
  const guest = { id, guest: true };
  try {
    for (const width of [1440, 390, 820]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
      for (const path of [
        "",
        "login",
        "register",
        "forgot",
        "reset",
        "verify",
      ]) {
        await page.goto("/" + path);
        await page
          .locator(path ? "h2" : "canvas")
          .first()
          .waitFor();
        if (!path)
          await expect(page.locator(".hero>div").first()).toHaveCSS(
            "opacity",
            "1",
          );
        await capture(path || "home");
      }
      await page.goto("/app/dashboard");
      await page.locator("h1").waitFor();
      for (const route of routes) {
        const path = pathFor(route);
        // Grant access only to this test guest for the admin screenshot.
        if (route === "Admin Panel") {
          await db.user.update({ where: guest, data: { role: "ADMIN" } });
          await page.reload();
          await page
            .locator('aside a[href="' + path + '"]')
            .waitFor({ state: "attached" });
        }
        if (width <= 1070)
          await page
            .getByRole("button", { name: "Navigation", exact: true })
            .click();
        await page.locator('aside a[href="' + path + '"]').click();
        await expect(page.locator("h1")).toHaveText(route);
        await page.evaluate(() => window.scrollTo(0, 0));
        if (route === "Trading Terminal")
          await page.locator("canvas").first().waitFor();
        if (route === "Admin Panel")
          await page.getByText("Users", { exact: true }).waitFor();
        await capture(path.slice(5));
        if (route === "Admin Panel")
          await db.user.update({ where: guest, data: { role: "USER" } });
        if (
          width === 1440 &&
          (route === "Dashboard" || route === "Trading Terminal")
        ) {
          await page.getByTitle("Toggle theme").click();
          await expect(page.locator("html")).toHaveClass(/light/);
          await capture("light-" + path.slice(5));
          await page.getByTitle("Toggle theme").click();
          await expect(page.locator("html")).not.toHaveClass(/light/);
        }
        if (route === "Trading Terminal") {
          if (width === 1440) {
            const chart = page.locator(".price .chart-canvas");
            await chart.hover();
            await expect(page.locator(".ohlc")).toHaveAttribute(
              "data-inspecting",
              "true",
            );
            await capture("crosshair", false);
            await page.mouse.move(0, 0);
            await expect(page.locator(".ohlc")).toHaveAttribute(
              "data-inspecting",
              "false",
            );
          }
          if (width === 390) {
            await page
              .getByRole("button", { name: "Trade NILA", exact: true })
              .click();
            await capture("ticket", false);
          }
          await page
            .getByRole("button", { name: "Review order", exact: true })
            .click();
          await expect(
            page.getByRole("dialog", { name: "Confirm paper order" }),
          ).toBeVisible();
          await capture("review", false);
          await page.keyboard.press("Escape");
          if (width === 390) await page.keyboard.press("Escape");
          await expect(page.getByRole("dialog")).toHaveCount(0);
        }
      }
      console.log("Finished", width, issues);
    }
  } finally {
    await db.user.update({ where: guest, data: { role: "USER" } });
    await db.$disconnect();
  }
  expect(routesChecked.size).toBe(validPaths.size * 3);
  expect([...new Set(issues)]).toEqual([]);
});
