import { expect, test } from "vitest";
import { chartTime } from "../../packages/shared";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { createServer } from "node:http";
import { io } from "socket.io-client";
import { app } from "../../apps/api/src/app";
import { db, env } from "../../apps/api/src/config";
import { overview, bars, stockList } from "../../apps/api/src/services/market";
import { live } from "../../apps/api/src/sockets";
import { advance } from "../../apps/api/src/services/live";
import { submit } from "../../apps/api/src/services/trading";
const headers = { Origin: env.APP_ORIGIN, "X-TradeX": "1" };
test("concurrent trading, reservation, ownership, expiry and rollback", async () => {
  const agent = request.agent(app),
    guest = await agent.post("/api/v1/auth/guest").set(headers).expect(201);
  const run = (await agent.get("/api/v1/runs").expect(200)).body[0];
  const base = "/api/v1/runs/" + run.id;
  const me = (await agent.get("/api/v1/auth/me")).body.id;
  const other = request.agent(app);
  await other.post("/api/v1/auth/guest").set(headers);
  await other.get(base + "/snapshot").expect(404);
  const ticket = {
    symbol: "NILA",
    qty: 10,
    side: "BUY",
    product: "DELIVERY",
    type: "MARKET",
    seq: 0,
  } as const;
  const key = randomUUID();
  const send = (v = {}, k = randomUUID()) =>
    agent
      .post(base + "/orders")
      .set(headers)
      .set("Idempotency-Key", k)
      .send({ ...ticket, ...v });
  await send({ expectedQuote: 1 }).expect(409);
  const result = await Promise.all([send({}, key), send({}, key)]);
  expect(result[0].body.id).toBe(result[1].body.id);
  const snapshot = async () =>
    (await agent.get(base + "/snapshot").expect(200)).body;
  let d = await snapshot();
  const raw = await db.run.findUniqueOrThrow({ where: { id: run.id } });
  const reference = overview(await stockList(db), await bars(db, raw));
  expect(d.stocks.map((s: any) => s.spark)).toEqual(
    reference.stocks.map((s) => s.spark),
  );
  expect(d.indices).toEqual(reference.indices);
  expect(d.trades).toHaveLength(1);
  expect(d.equity).toBe(100000000 - d.trades[0].fee);
  const seq = () => d.run.seq;
  await send({ side: "SELL", qty: 11, seq: seq() }).expect(422);
  await send({ qty: 10000, seq: seq() }).expect(422);
  d = await snapshot();
  const s = d.stocks.find((s: any) => s.symbol === "NILA");
  const pending = await send({
    type: "LIMIT",
    price: s.lower,
    seq: seq(),
  }).expect(201);
  expect((await snapshot()).wallet.reserved).toBeGreaterThan(0);
  await agent
    .post(base + "/orders/" + pending.body.id + "/cancel")
    .set(headers)
    .expect(200);
  d = await snapshot();
  expect(d.wallet.reserved).toBe(0);
  await send({ side: "SELL", type: "STOP", price: s.upper, seq: seq() }).expect(
    201,
  );
  await send({
    type: "LIMIT",
    price: s.upper,
    seq: seq(),
    product: "INTRADAY",
  }).expect(201);
  d = await snapshot();
  expect(d.trades).toHaveLength(3);
  const candle = await db.candle.findFirstOrThrow({
    where: { runId: run.id, minute: 65, stock: { symbol: "NILA" } },
  });
  const { stockId, day, time, open, high, low, close, volume } = candle;
  await db.candle.create({
    data: {
      runId: run.id,
      stockId,
      day,
      time,
      open,
      high,
      low,
      close,
      volume,
      minute: 364,
    },
  });
  await db.run.update({ where: { id: run.id }, data: { minute: 364 } });
  await advance(me, run.id, "step");
  expect((await snapshot()).holdings.length).toBe(0);
  const runId = run.id;
  const before = await db.wallet.findUniqueOrThrow({ where: { runId } });
  await expect(
    db.$transaction(async (tx) => {
      await tx.wallet.update({ where: { runId }, data: { cash: 0 } });
      await tx.ledger.create({
        data: {
          walletId: before.id,
          amount: 1,
          balance: 1,
          kind: "OPENING",
          description: "duplicate",
        },
      });
    }),
  ).rejects.toThrow();
  expect((await db.wallet.findUniqueOrThrow({ where: { runId } })).cash).toBe(
    before.cash,
  );
  await expect(submit(me, runId, ticket, randomUUID())).rejects.toThrow(
    "expired",
  );
  const server = createServer(app),
    hub = live(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = "http://127.0.0.1:" + (server.address() as any).port;
  for (const valid of [false, true]) {
    const socket = io(url, {
      auth: { run: run.id },
      transports: ["websocket"],
      extraHeaders: {
        Origin: env.APP_ORIGIN,
        Cookie: valid ? guest.headers["set-cookie"][0].split(";")[0] : "",
      },
      reconnection: false,
    });
    const ok = await new Promise((resolve) => {
      socket.once("connect", () => resolve(true));
      socket.once("connect_error", () => resolve(false));
    });
    socket.disconnect();
    expect(ok).toBe(valid);
  }
  await hub.close();
}, 30000);

test("mandated round trip posts exact paise to the wallet, holdings, trades and ledger", async () => {
  const a = request.agent(app);
  await a.post("/api/v1/auth/guest").set(headers).expect(201);
  const runId = (await a.get("/api/v1/runs")).body[0].id;
  const stockId = (
    await db.stock.findUniqueOrThrow({ where: { symbol: "NILA" } })
  ).id;
  // Supply controlled quotes inside this isolated run, with a ₹100 previous close.
  const bar = (day: number, minute: number, close: number) => ({
    runId,
    day,
    minute,
    stockId,
    open: close,
    close,
    low: close,
    high: close,
    time: chartTime(day, minute),
    volume: 100,
  });
  await db.candle.create({ data: bar(0, 374, 10000) });
  for (const [minute, price, qty, cash, remaining, realised] of [
    [0, 10000, 10, 99899950, 10, 0],
    [1, 11000, 4, 99943928, 6, 3958],
    [2, 9000, 6, 99997901, 0, -2099],
  ]) {
    await db.candle.create({ data: bar(1, minute, price) });
    const r = await db.run.update({
      where: { id: runId },
      data: { minute, day: 1, playing: false, rates: [5, 0, 0, 0, 0] },
    });
    const order = await a
      .post("/api/v1/runs/" + runId + "/orders")
      .set(headers)
      .set("Idempotency-Key", randomUUID())
      .send({
        symbol: "NILA",
        side: minute ? "SELL" : "BUY",
        product: "DELIVERY",
        type: "MARKET",
        qty,
        seq: r.seq,
        expectedQuote: price,
      })
      .expect(201);
    const wallet = await db.wallet.findUniqueOrThrow({ where: { runId } });
    expect(wallet.cash).toBe(BigInt(cash));
    expect(wallet.realised).toBe(BigInt(realised));
    expect((await db.holding.findFirstOrThrow({ where: { runId } })).qty).toBe(
      remaining,
    );
    expect(
      (await db.ledger.findFirstOrThrow({ where: { orderId: order.body.id } }))
        .balance,
    ).toBe(wallet.cash);
  }
  expect(
    (
      await db.trade.findMany({ where: { runId }, orderBy: { time: "asc" } })
    ).map((t) => t.fee),
  ).toEqual([50n, 22n, 27n]);
});
test("session close expires reserved buys and carries delivery at the previous close", async () => {
  const a = request.agent(app);
  await a.post("/api/v1/auth/guest").set(headers).expect(201);
  const userId = (await a.get("/api/v1/auth/me")).body.id;
  const runId = (await a.get("/api/v1/runs")).body[0].id;
  const ticket = {
    symbol: "NILA",
    qty: 2,
    side: "BUY",
    type: "MARKET",
    product: "DELIVERY",
    seq: 0,
  } as const;
  await submit(userId, runId, ticket, randomUUID());
  await submit(
    userId,
    runId,
    { ...ticket, type: "LIMIT", price: 99880, seq: 1 },
    randomUUID(),
  );
  await db.run.update({
    where: { id: runId },
    data: { minute: 374, playing: false },
  });
  const current = await db.candle.findMany({ where: { runId, minute: 65 } });
  await db.candle.createMany({
    data: current.map(({ stockId, open, high, low, close, volume }) => ({
      stockId,
      open,
      high,
      low,
      close,
      volume,
      runId,
      minute: 374,
      day: 0,
      time: chartTime(0, 374),
    })),
  });
  await advance(userId, runId, "step");
  expect(await db.order.count({ where: { runId, status: "EXPIRED" } })).toBe(1);
  await advance(userId, runId, "nextDay");
  const d = (await a.get("/api/v1/runs/" + runId + "/snapshot").expect(200))
    .body;
  expect(d.run.day).toBe(1);
  expect(d.wallet.reserved).toBe(0);
  expect(d.holdings[0].qty).toBe(2);
  expect(d.holdings[0].close).toBe(
    Number(current.find((c) => c.stockId === d.holdings[0].stockId)!.close),
  );
});

test("a cancellation racing an eligible fill consumes the reservation exactly once", async () => {
  const a = request.agent(app);
  await a.post("/api/v1/auth/guest").set(headers).expect(201);
  const runId = (await a.get("/api/v1/runs")).body[0].id;
  const base = "/api/v1/runs/" + runId;
  const snapshot = async () =>
    (await a.get(base + "/snapshot").expect(200)).body;
  const d = await snapshot(),
    s = d.stocks.find((q: any) => q.symbol === "NILA");
  const ticket = {
    symbol: "NILA",
    qty: 2,
    side: "BUY",
    type: "LIMIT",
    product: "DELIVERY",
    price: s.close - 5,
    seq: 0,
  };
  const order = (
    await a
      .post(base + "/orders")
      .set(headers)
      .set("Idempotency-Key", randomUUID())
      .send(ticket)
      .expect(201)
  ).body;
  const event = await db.marketEvent.create({
    data: {
      stockId: s.id,
      minute: d.run.minute + 1,
      impact: -10,
      title: "Race test gap",
    },
  });
  try {
    const [, cancel] = await Promise.all([
      a
        .post(base + "/control")
        .set(headers)
        .send({ action: "step" })
        .expect(200),
      a.post(base + "/orders/" + order.id + "/cancel").set(headers),
    ]);
    const after = await snapshot();
    expect(after.wallet.reserved).toBe(0);
    expect([200, 409]).toContain(cancel.status);
    const filled = cancel.status === 409;
    expect(after.orders[0].status).toBe(filled ? "FILLED" : "CANCELLED");
    expect(after.trades).toHaveLength(filled ? 1 : 0);
    expect(after.ledger).toHaveLength(filled ? 2 : 1);
    if (filled) expect(after.trades[0].price).toBeLessThan(ticket.price);
    else expect(after.wallet.cash).toBe(d.wallet.cash);
  } finally {
    await db.marketEvent.delete({ where: { id: event.id } });
  }
});
