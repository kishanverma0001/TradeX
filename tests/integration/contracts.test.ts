import { expect, test } from "vitest";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import request from "supertest";
import { app } from "../../apps/api/src/app";
import { db, env } from "../../apps/api/src/config";
import { advance } from "../../apps/api/src/services/live";
const root = "/api/v1";
const headers = { Origin: env.APP_ORIGIN, "X-TradeX": "1" };
const contract = JSON.parse(
  readFileSync("apps/web/public/openapi.json", "utf8"),
);
const operations = Object.entries(contract.paths).flatMap(([path, m]) =>
  Object.keys(m as object).map((method) => ({
    method: method as "get" | "post" | "patch" | "delete",
    path,
  })),
);
async function demo() {
  const a = request.agent(app);
  await a
    .post(root + "/auth/guest")
    .set(headers)
    .expect(201);
  const user = (await a.get(root + "/auth/me").expect(200)).body;
  const run = (await a.get(root + "/runs").expect(200)).body[0];
  return { a, user, run, base: root + "/runs/" + run.id };
}
test("the documented API requires a session on every private route and an admin role for every admin route", async () => {
  const { a } = await demo();
  expect(operations).toHaveLength(88);
  const publicPaths = [
    "/preview",
    "/health",
    ...[
      "guest",
      "register",
      "login",
      "options",
      "google",
      "google/callback",
      "verify-email",
      "reset-password",
      "forgot-password",
    ].map((p) => "/auth/" + p),
  ];
  for (const { method, path } of operations) {
    if (publicPaths.includes(path)) continue;
    const endpoint =
      root +
      path.replaceAll("{symbol}", "NILA").replace(/\{\w+\}/g, randomUUID());
    const r = await request(app)[method](endpoint).set(headers);
    expect(r.status, method + " " + path).toBe(401);
    if (path.startsWith("/admin/"))
      await a[method](endpoint).set(headers).expect(403);
  }
}, 30000);
test("authenticated reads, scoped writes, preview, reservation, cancellation, retry and order events", async () => {
  const { a, run, base, user } = await demo(),
    other = await demo();
  const get = async (p: string) => (await a.get(root + p).expect(200)).body;
  const runPath = "/runs/" + run.id;
  await a
    .post(base + "/control")
    .set(headers)
    .send({ action: "pause" })
    .expect(200);
  for (const path of [
    "/health",
    "/preview",
    "/auth/options",
    "/strategies",
    "/backtests",
    "/journal?run=" + run.id,
  ])
    await get(path);
  expect(await get("/scenarios")).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: run.scenarioId })]),
  );
  expect((await get(runPath)).playing).toBe(false);
  const snap = await get(runPath + "/snapshot");
  const q = await get("/stocks/NILA?run=" + run.id);
  expect(q.symbol).toBe("NILA");
  expect(
    (await get("/stocks/search?q=NiLa")).map((s: any) => s.symbol),
  ).toEqual(["NILA"]);
  expect(await get("/stocks")).toHaveLength(50);
  for (const suffix of [
    "overview",
    "indices",
    "gainers",
    "losers",
    "sectors",
  ]) {
    const result = await get("/markets/" + suffix);
    if (suffix === "overview") expect(result.equity).toBe(snap.equity);
    else expect(Array.isArray(result)).toBe(true);
    await other.a
      .get(root + "/markets/" + suffix + "?run=" + run.id)
      .expect(404);
  }
  for (const suffix of [
    "portfolio",
    "orders",
    "trades",
    "holdings",
    "positions",
    "wallet",
    "transactions",
    "performance",
    "analytics",
    "analytics/calendar",
    "analytics/drawdown",
    "analytics/pnl",
    "candles?symbol=NILA",
  ]) {
    const result = await get(runPath + "/" + suffix);
    expect(result).toBeDefined();
    await other.a.get(base + "/" + suffix).expect(404);
  }
  const ticket = {
    side: "BUY",
    product: "DELIVERY",
    qty: 3,
    type: "LIMIT",
    symbol: "NILA",
    price: q.close - q.tick,
    seq: snap.run.seq,
  };
  const preview = (
    await a
      .post(base + "/orders/preview")
      .set(headers)
      .send(ticket)
      .expect(200)
  ).body;
  expect(preview.immediate).toBe(false);
  expect((await get(runPath + "/wallet")).reserved).toBe(0);
  const key = randomUUID();
  const send = (qty: number) =>
    a
      .post(base + "/orders")
      .set(headers)
      .set("Idempotency-Key", key)
      .send({ ...ticket, qty });
  const { body: o } = await send(3).expect(201);
  await send(2).expect(409);
  expect((await get(runPath + "/wallet")).reserved).toBe(preview.total);
  const orderPath = base + "/orders/" + o.id;
  await other.a.get(orderPath).expect(404);
  await other.a
    .post(orderPath + "/cancel")
    .set(headers)
    .expect(404);
  await a
    .post(orderPath + "/cancel")
    .set(headers)
    .expect(200);
  await a
    .post(orderPath + "/cancel")
    .set(headers)
    .expect(409);
  expect((await send(3).expect(201)).body.status).toBe("CANCELLED");
  const detail = (await a.get(orderPath).expect(200)).body;
  expect(detail.orderEvents.map((e: any) => e.status).sort()).toEqual([
    "CANCELLED",
    "OPEN",
  ]);
  expect(await get(runPath + "/wallet")).toMatchObject({
    cash: 100000000,
    reserved: 0,
  });
  expect(await get(runPath + "/transactions")).toHaveLength(1);
  expect((await get("/users/profile")).userId).toBe(user.id);
  await a
    .patch(root + "/users/profile")
    .set(headers)
    .send({ name: "QA Test" })
    .expect(200);
  await a
    .patch(root + "/users/preferences")
    .set(headers)
    .send({ theme: "light", notify: false })
    .expect(200);
  expect(await get("/users/profile")).toMatchObject({
    name: "QA Test",
    theme: "light",
    notify: false,
  });
  const lists = root + "/watchlists";
  const l = (
    await a.post(lists).set(headers).send({ name: "QA List" }).expect(201)
  ).body;
  await other.a
    .patch(lists + "/" + l.id)
    .set(headers)
    .send({ name: "No" })
    .expect(404);
  await a
    .patch(lists + "/" + l.id)
    .set(headers)
    .send({ name: "New list" })
    .expect(200);
  const alert = (
    await a
      .post(root + "/alerts")
      .set(headers)
      .send({ runId: run.id, symbol: "NILA", level: 1000, type: "MOVE" })
      .expect(200)
  ).body;
  expect(await get("/alerts?run=" + run.id)).toHaveLength(1);
  await a
    .delete(root + "/alerts/" + alert.id)
    .set(headers)
    .expect(200);
  const notice = (await get("/notifications"))[0];
  await a
    .patch(root + "/notifications/" + notice.id + "/read")
    .set(headers)
    .expect(200);
  await a
    .delete(root + "/notifications/" + notice.id)
    .set(headers)
    .expect(200);
  expect(await get("/notifications")).toHaveLength(0);
}, 30000);
test("editing or deleting an absent journal item cannot report success", async () => {
  const { a, run } = await demo();
  const data = { details: { notes: "Test" }, runId: run.id };
  const p =
    root +
    "/journal/" +
    (
      await a
        .post(root + "/journal")
        .set(headers)
        .send(data)
        .expect(201)
    ).body.id;
  expect((await a.get(p).expect(200)).body.details).toEqual(data.details);
  await a.patch(p).set(headers).send(data).expect(200);
  await a.delete(p).set(headers).expect(200);
  await a.patch(p).set(headers).send(data).expect(404);
  await a.delete(p).set(headers).expect(404);
});
test("admin operations are audited, suspended sessions stop and missing references have client errors", async () => {
  const { a, user } = await demo(),
    other = await demo();
  const p = root + "/admin";
  await db.user.update({
    where: { id: user.id, guest: true },
    data: { role: "ADMIN" },
  });
  try {
    await a.get(p + "/users").expect(200);
    const status = p + "/users/" + other.user.id + "/status";
    await a.patch(status).set(headers).send({ suspended: true }).expect(200);
    await other.a.get(root + "/auth/me").expect(401);
    await a.patch(status).set(headers).send({ suspended: false }).expect(200);
    const name = "QA " + randomUUID();
    await a
      .post(p + "/scenarios")
      .set(headers)
      .send({ name, noise: 1, drift: 0 })
      .expect(200);
    const stock = await db.stock.findUniqueOrThrow({
      where: { symbol: "NILA" },
    });
    await a
      .patch(p + "/stocks/" + stock.id)
      .set(headers)
      .send({ active: stock.active })
      .expect(200);
    await a
      .post(p + "/market-events")
      .set(headers)
      .send({ title: name, impact: 0, minute: 180, stockId: stock.id })
      .expect(200);
    expect(
      (await a.get(p + "/audit-logs").expect(200)).body.filter(
        (x: any) => x.userId === user.id,
      ),
    ).toHaveLength(5);
    await a
      .patch(p + "/users/" + randomUUID() + "/status")
      .set(headers)
      .send({ suspended: true })
      .expect(404);
    await a
      .post(p + "/market-events")
      .set(headers)
      .send({ title: name, impact: 0, minute: 180, stockId: randomUUID() })
      .expect(422);
  } finally {
    await db.user.update({ where: { id: user.id }, data: { role: "USER" } });
  }
});
test("a disabled instrument cannot acquire a new position through a resting buy", async () => {
  const { a, base, user, run } = await demo();
  const stock = await db.stock.findUniqueOrThrow({
    where: { symbol: "KAVERI" },
  });
  const q = (await a.get(root + "/stocks/KAVERI").expect(200)).body;
  const { body: o } = await a
    .post(base + "/orders")
    .set(headers)
    .set("Idempotency-Key", randomUUID())
    .send({
      side: "BUY",
      product: "DELIVERY",
      qty: 1,
      type: "LIMIT",
      symbol: q.symbol,
      price: q.close - q.tick,
      seq: 0,
    })
    .expect(201);
  expect(o.status).toBe("OPEN");
  // The next quote crosses the limit. Use a controlled gap in our test run.
  await db.candle.updateMany({
    where: { runId: run.id, stockId: stock.id, minute: run.minute },
    data: { close: q.lower, low: q.lower },
  });
  try {
    await db.stock.update({ where: { id: stock.id }, data: { active: false } });
    await advance(user.id, run.id, "step");
    expect(
      (await a.get(base + "/orders/" + o.id).expect(200)).body.status,
    ).toBe("CANCELLED");
    expect((await a.get(base + "/wallet").expect(200)).body).toMatchObject({
      cash: 100000000,
      reserved: 0,
    });
  } finally {
    await db.stock.update({
      where: { id: stock.id },
      data: { active: stock.active },
    });
  }
});
