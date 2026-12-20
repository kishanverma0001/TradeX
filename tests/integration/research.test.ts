import { expect, test } from "vitest";
import { randomUUID } from "node:crypto";
import request from "supertest";
import {
  advance,
  unpack,
  type EventMap,
} from "../../apps/api/src/services/live";
import { app } from "../../apps/api/src/app";
import { db, env } from "../../apps/api/src/config";
const headers = { Origin: env.APP_ORIGIN, "X-TradeX": "1" };
const url = "/api/v1";
async function guest() {
  const a = request.agent(app);
  await a
    .post(url + "/auth/guest")
    .set(headers)
    .expect(201);
  return a;
}
test("replay clock, private journal, alerts, backtest isolation and audit", async () => {
  const a = await guest(),
    b = await guest();
  const get = (path: string) => a.get(url + path);
  const post = (path: string, data: any) =>
    a
      .post(url + path)
      .set(headers)
      .send(data);
  const practice = (await get("/runs")).body[0];
  const datasets = (await get("/datasets")).body;
  const replay = datasets.find((d: any) => d.kind === "REPLAY");
  const r = (
    await post("/runs", {
      datasetId: replay.id,
      scenarioId: replay.scenarioId,
    }).expect(201)
  ).body;
  const base = "/runs/" + r.id;
  expect((await get(base + "/candles?symbol=NILA")).body).toHaveLength(1);
  for (const symbol of ["NILA", "SUTRA"])
    await post("/alerts", {
      runId: r.id,
      symbol,
      level: 1,
      type: "ABOVE",
    }).expect(200);
  for (let i = 0; i < 2; i++)
    await post(base + "/control", { action: "step" }).expect(200);
  expect((await get(base + "/candles?symbol=NILA")).body).toHaveLength(3);
  expect(
    (await get("/notifications")).body.filter((n: any) =>
      n.message.includes("alert"),
    ),
  ).toHaveLength(2);
  const tick = await db.outbox.findFirstOrThrow({
    where: { runId: r.id, seq: 1 },
  });
  const events = unpack(tick.events as EventMap);
  expect(events.filter((e) => e.name === "alert:triggered")).toHaveLength(2);
  expect(events.filter((e) => e.name === "notification:new")).toHaveLength(2);
  expect(events.find((e) => e.name === "candle:update")?.data).toHaveLength(50);
  const entry = (
    await post("/journal", {
      runId: r.id,
      details: { notes: "private" },
    }).expect(201)
  ).body;
  await b.get(url + "/journal/" + entry.id).expect(404);
  const image =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  const note = { runId: r.id, details: { notes: "With image" }, image };
  await post("/journal", note).expect(201);
  await post("/journal", {
    ...note,
    image: image.replace("mNk", "nNk"),
  }).expect(400);
  const v = {
    name: "RSI",
    symbol: "NILA",
    datasetId: r.datasetId,
    capital: 100000000,
    fast: 9,
    slow: 26,
    qty: 20,
    stop: 1,
    target: 5,
    brokerage: 5,
    slippage: 2,
  };
  await post("/backtests", v).expect(400);
  const history = datasets.find((d: any) => d.kind === "HISTORY");
  const config = { ...v, datasetId: history.id };
  const preset = { name: "Opening plan", config };
  await post("/strategies", { ...preset, config: v }).expect(400);
  const p = (await post("/strategies", preset).expect(201)).body;
  expect((await get("/strategies")).body).toHaveLength(1);
  expect((await b.get(url + "/strategies")).body).toHaveLength(0);
  const path = url + "/strategies/" + p.id;
  await b.patch(path).set(headers).send(preset).expect(404);
  await b.delete(path).set(headers).expect(404);
  await a
    .patch(path)
    .set(headers)
    .send({ ...preset, name: "Updated plan" })
    .expect(200);
  const experiment = (await post("/backtests", config).expect(201)).body;
  await a.delete(path).set(headers).expect(200);
  expect((await get("/backtests/" + experiment.id)).body.config).toEqual(
    config,
  );
  await post("/journal", { runId: r.id, details: { rating: "6" } }).expect(422);
  await post("/journal", { runId: r.id, details: { notes: 5 } }).expect(422);
  expect((await get("/runs/" + practice.id + "/wallet")).body.cash).toBe(
    100000000,
  );
  await get("/admin/dashboard").expect(403);
  const userId = (await get("/auth/me")).body.id;
  await db.user.update({
    where: { id: userId },
    data: { role: "ADMIN", verified: true, guest: false },
  });
  await get("/admin/dashboard").expect(200);
  const name = "Test " + randomUUID();
  await post("/admin/challenges", {
    name,
    scenarioId: r.scenarioId,
    delay: 60,
    duration: 30,
  }).expect(200);
  const c = (await get("/challenges")).body.find((c: any) => c.name === name);
  const contest = (await post("/challenges/" + c.id + "/join", {}).expect(201))
    .body;
  await post("/challenges/" + c.id + "/join", {}).expect(409);
  await post("/runs/" + contest.id + "/control", { action: "step" }).expect(
    400,
  );
  const board = (await get("/challenges/" + c.id + "/leaderboard")).body;
  expect(board[0]).toMatchObject({ equity: 100000000 });
  expect(board[0]).not.toHaveProperty("email");
  expect((await get("/admin/audit-logs")).body[0].details).toBe(name);
  await db.challenge.update({
    where: { id: c.id },
    data: { start: new Date(Date.now() - 1000) },
  });
  await advance(userId, contest.id);
  const submit = (type: string, product: string, seq: number, price?: number) =>
    a
      .post(url + "/runs/" + contest.id + "/orders")
      .set(headers)
      .set("Idempotency-Key", randomUUID())
      .send({ symbol: "NILA", side: "BUY", qty: 2, type, product, seq, price });
  await submit("MARKET", "INTRADAY", 1).expect(201);
  await submit("LIMIT", "DELIVERY", 2, 99880).expect(201);
  const current = async () =>
    (await get("/runs/" + contest.id + "/snapshot").expect(200)).body;
  const before = await current();
  expect(before.wallet.reserved).toBeGreaterThan(0);
  expect(before.holdings[0].qty).toBe(2);
  await a
    .patch(url + "/admin/challenges/" + c.id)
    .set(headers)
    .expect(200);
  const after = await current();
  expect(after.run).toMatchObject({ minute: 375, playing: false });
  expect(after.holdings).toHaveLength(0);
  expect(after.wallet.reserved).toBe(0);
  expect(after.trades).toHaveLength(2);
  expect(after.trades[0].price).toBe(before.trades[0].price);
  expect(after.orders.some((o: any) => o.status === "EXPIRED")).toBe(true);
  await submit("MARKET", "DELIVERY", after.run.seq).expect(400);
  await db.user.update({
    where: { id: userId },
    data: { role: "USER", guest: true },
  });
}, 30000);
test("two concurrent sells cannot allocate the same shares; a gap fills at the quote", async () => {
  const a = await guest(),
    r = (await a.get(url + "/runs")).body[0],
    base = url + "/runs/" + r.id;
  const snapshot = async () => (await a.get(base + "/snapshot")).body;
  const send = (v: any) =>
    a
      .post(base + "/orders")
      .set(headers)
      .set("Idempotency-Key", randomUUID())
      .send({
        symbol: "NILA",
        qty: 10,
        type: "MARKET",
        product: "DELIVERY",
        seq: 0,
        side: "BUY",
        ...v,
      });
  await send({}).expect(201);
  const d = await snapshot(),
    s = d.stocks.find((s: any) => s.symbol === "NILA");
  const stop = {
    side: "SELL",
    type: "STOP",
    seq: d.run.seq,
    price: s.close - 5,
  };
  const both = await Promise.all([send(stop), send(stop)]);
  expect(both.map((r) => r.status).sort()).toEqual([201, 422]);
  const event = await db.marketEvent.create({
    data: {
      stockId: s.id,
      minute: r.minute + 1,
      impact: -8,
      title: "Synthetic price gap",
    },
  });
  try {
    await a
      .post(base + "/control")
      .set(headers)
      .send({ action: "step" })
      .expect(200);
    const after = await snapshot();
    expect(after.holdings).toHaveLength(0);
    expect(after.trades[0].price).toBe(
      after.stocks.find((x: any) => x.symbol === "NILA").close,
    );
    expect(after.trades[0].price).toBeLessThan(stop.price);
  } finally {
    await db.marketEvent.delete({ where: { id: event.id } });
  }
}, 20000);

test("watchlist order must be a complete permutation and new stocks append after gaps", async () => {
  const a = await guest();
  const read = async () =>
    (await a.get(url + "/watchlists").expect(200)).body[0];
  const { id, watchItems } = await read();
  const path = url + "/watchlists/" + id;
  const ids = watchItems.map((item: { id: string }) => item.id);
  const reorder = (items: string[]) =>
    a.patch(path).set(headers).send({ items });
  await reorder([ids[0], ids[0], ...ids.slice(2)]).expect(409);
  await reorder(ids.slice(1)).expect(409);
  await reorder(ids.reverse()).expect(200);
  const symbol = watchItems.at(-1).stock.symbol;
  await a
    .delete(path + "/stocks/" + symbol)
    .set(headers)
    .expect(200);
  await a
    .post(path + "/stocks")
    .set(headers)
    .send({ symbol })
    .expect(200);
  const after = (await read()).watchItems;
  expect(after.at(-1).stock.symbol).toBe(symbol);
  expect(new Set(after.map((item: { rank: number }) => item.rank)).size).toBe(
    ids.length,
  );
});
test("unread counts span pages and marking all read stays private", async () => {
  const a = await guest(),
    b = await guest();
  const userId = (await a.get(url + "/auth/me")).body.id;
  await db.notification.createMany({
    data: Array.from({ length: 103 }, (_, i) => ({
      userId,
      message: "Test " + i,
    })),
  });
  const count = async (agent: typeof a) =>
    (await agent.get(url + "/notifications/unread-count").expect(200)).body
      .count;
  expect(await count(a)).toBe(103);
  expect(await count(b)).toBe(0);
  expect((await a.get(url + "/notifications?offset=100")).body).toHaveLength(3);
  await b
    .patch(url + "/notifications/all/read")
    .set(headers)
    .expect(200);
  expect(await count(a)).toBe(103);
  await a
    .patch(url + "/notifications/all/read")
    .set(headers)
    .expect(200);
  expect(await count(a)).toBe(0);
});
