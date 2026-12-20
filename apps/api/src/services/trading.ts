import { type Order, type Run } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { type Tx, db, check, json } from "../config";
import { settlement, fees } from "../../../../packages/engine/accounting";
import { limits } from "../../../../packages/engine/simulation";
import { eligible } from "../../../../packages/engine/matching";
import { chartTime, type Ticket } from "../../../../packages/shared";
import { owned } from "./market";
import { enqueue, mark, prices, notice, publish, type EventMap } from "./live";
const heldKey = (o: Pick<Order, "product" | "stockId" | "runId">) => ({
  runId_stockId_product: {
    runId: o.runId,
    stockId: o.stockId,
    product: o.product,
  },
});
async function status(tx: Tx, o: Order, status: string) {
  await tx.orderEvent.create({ data: { orderId: o.id, status } });
  return tx.order.update({
    where: { id: o.id },
    data: { status, reserved: 0 },
  });
}
async function release(tx: Tx, o: Order) {
  if (o.reserved)
    await tx.wallet.update({
      where: { runId: o.runId },
      data: { reserved: { decrement: o.reserved } },
    });
  if (o.side === "SELL")
    await tx.holding.update({
      where: heldKey(o),
      data: { reserved: { decrement: o.qty } },
    });
}
async function fill(tx: Tx, r: Run, o: Order, price: bigint, events: EventMap) {
  check(o.status === "OPEN" && price > 0n, "Order no longer eligible");
  const runId = r.id,
    where = heldKey(o),
    h = await tx.holding.findUnique({ where });
  const a = settlement(
    o.side,
    price,
    o.qty,
    h?.qty || 0,
    h?.cost || 0n,
    r.rates as number[],
  );
  const w = await tx.wallet.update({
    where: { runId },
    data: {
      cash: { increment: a.delta },
      charges: { increment: a.fee },
      realised: { increment: a.profit },
    },
  });
  const data = { qty: a.qty, cost: a.cost };
  await tx.holding.upsert({
    where,
    create: { ...where.runId_stockId_product, ...data },
    update: data,
  });
  const stock = await tx.stock.findUniqueOrThrow({ where: { id: o.stockId } });
  const time = chartTime(r.day, r.minute);
  const trade = await tx.trade.create({
    data: {
      orderId: o.id,
      runId,
      stockId: o.stockId,
      side: o.side,
      product: o.product,
      qty: o.qty,
      price,
      fee: a.fee,
      breakdown: json(a.breakdown),
      profit: a.profit,
      time,
    },
  });
  const description = o.side + " " + o.qty + " " + stock.symbol;
  await tx.ledger.create({
    data: {
      orderId: o.id,
      walletId: w.id,
      kind: o.side,
      amount: a.delta,
      balance: w.cash,
      description,
    },
  });
  const buy = o.side === "BUY";
  await tx.journal.create({
    data: {
      runId,
      userId: r.userId,
      tradeId: trade.id,
      details: json({
        stock: stock.symbol,
        quantity: o.qty,
        [buy ? "entryPrice" : "exitPrice"]: Number(price) / 100,
        [buy ? "entryTime" : "exitTime"]: time,
        profit: Number(a.profit) / 100,
      }),
    },
  });
  enqueue(events, "order:executed", trade);
  events["wallet:update"] = w;
  await notice(
    tx,
    r,
    events,
    (o.type === "MARKET" ? "" : o.type + " triggered · ") +
      description +
      " filled",
  );
  return status(tx, o, "FILLED");
}
export async function cancel(
  tx: Tx,
  r: Run,
  o: Order,
  events: EventMap,
  expire = false,
) {
  check(
    o.runId === r.id && o.status === "OPEN",
    "Order is no longer open",
    409,
  );
  await release(tx, o);
  enqueue(events, "order:cancelled", o.id);
  events["wallet:update"] = r.id;
  await notice(tx, r, events, "Order " + (expire ? "expired" : "cancelled"));
  return status(tx, o, expire ? "EXPIRED" : "CANCELLED");
}
export async function submit(
  userId: string,
  runId: string,
  v: Ticket,
  key?: string,
) {
  return db.$transaction(async (tx) => {
    // Every writer takes the same run lock before observing quotes or free inventory.
    const r = await owned(tx, userId, runId, true),
      events: EventMap = {};
    if (key) {
      const previous = await tx.order.findUnique({
        where: { runId_key: { runId, key } },
        include: { stock: true },
      });
      if (previous) {
        check(
          previous.stock.symbol === v.symbol &&
            previous.qty === v.qty &&
            previous.product === v.product &&
            previous.side === v.side &&
            previous.type === v.type &&
            Number(previous.price) === (v.price || 0),
          "Key was already used for another order",
          409,
        );
        return previous;
      }
    }
    // Serialize purchases with an instrument suspension. Holders may still sell.
    if (v.side === "BUY" && key)
      await tx.$queryRaw`SELECT id FROM "Stock" WHERE symbol=${v.symbol} FOR SHARE`;
    const s = await tx.stock.findUnique({ where: { symbol: v.symbol } });
    check(s && (s.active || v.side === "SELL"), "Unknown or inactive stock");
    const { id: stockId } = s,
      { qty, product, type, side } = v;
    const quotes = await prices(tx, r),
      quote = quotes.get(stockId);
    check(r.minute >= 0 && r.minute < 375 && quote, "Market closed");
    if (r.challengeId) {
      const c = await tx.challenge.findUniqueOrThrow({
        where: { id: r.challengeId },
      });
      check(
        c.active && Date.now() >= +c.start && Date.now() < +c.end,
        "Challenge closed",
      );
    }
    check(
      v.seq <= r.seq &&
        r.seq - v.seq <= 2 &&
        (v.expectedQuote === undefined || BigInt(v.expectedQuote) === quote),
      "Quote expired. Review again.",
      409,
    );
    // Concurrent reservations may increment the sequence without moving the market.
    if (v.seq < r.seq && v.expectedQuote === undefined) {
      const intervening = await tx.outbox.findMany({
        where: { runId, seq: { gt: v.seq } },
        select: { events: true },
      });
      check(
        intervening.length === r.seq - v.seq &&
          intervening.every(
            (row) => !("market:update" in (row.events as EventMap)),
          ),
        "Quote expired. Review again.",
        409,
      );
    }
    check(
      product !== "INTRADAY" || r.minute < 365,
      "Intraday square-off has started",
    );
    const price = v.price ? BigInt(v.price) : null,
      level = price ?? quote;
    const base = r.day
      ? (await prices(tx, r, 374, r.day - 1)).get(stockId)!
      : s.base;
    const { lower, upper } = limits(base, s.tick);
    check(
      level >= lower && level <= upper && level % BigInt(s.tick) === 0n,
      "Outside circuit or invalid tick. Use ₹0.05 increments.",
    );
    const now = eligible(side, type, quote, level),
      buy = side === "BUY";
    const gross = (now ? quote : level) * BigInt(qty),
      { fee } = fees(gross, r.rates as number[]),
      total = buy ? gross + fee : gross - fee;
    const w = await tx.wallet.findUniqueOrThrow({ where: { runId } }),
      where = heldKey({ runId, stockId, product }),
      h = await tx.holding.findUnique({ where });
    const reason = buy
      ? total > w.cash - w.reserved
        ? "Insufficient available funds"
        : null
      : !h || qty > h.qty - h.reserved
        ? "Insufficient available shares"
        : null;
    if (!key) {
      check(!reason, reason || "Invalid order");
      return { quote, fee, total, seq: r.seq, immediate: now };
    }
    const reserved = !reason && !now && buy ? total : 0n;
    const o = await tx.order.create({
      data: {
        key,
        runId,
        stockId,
        qty,
        product,
        type,
        side,
        price,
        reserved,
        reason,
        status: reason ? "REJECTED" : "OPEN",
      },
    });
    await tx.orderEvent.create({ data: { orderId: o.id, status: o.status } });
    if (reason) {
      events["order:rejected"] = o;
      await notice(tx, r, events, reason);
      await publish(tx, r, events);
      return o;
    }
    events["order:placed"] = o;
    let result = o;
    if (now) result = await fill(tx, r, o, quote, events);
    else if (buy)
      await tx.wallet.update({
        where: { runId },
        data: { reserved: { increment: reserved } },
      });
    else
      await tx.holding.update({
        where,
        data: { reserved: { increment: qty } },
      });
    events["portfolio:update"] = { equity: await mark(tx, r, quotes) };
    events["wallet:update"] = runId;
    await publish(tx, r, events);
    return result;
  });
}
export async function match(
  tx: Tx,
  r: Run,
  quotes: Map<string, bigint>,
  events: EventMap,
  closing = false,
) {
  const runId = r.id;
  for (const o of await tx.order.findMany({
    where: { runId, status: "OPEN" },
    orderBy: { createdAt: "asc" },
  })) {
    if (
      closing ||
      r.minute >= 375 ||
      (r.minute >= 365 && o.product === "INTRADAY")
    ) {
      await cancel(tx, r, o, events, true);
      continue;
    }
    if (o.side === "BUY") {
      const [stock] = await tx.$queryRaw<
        { active: boolean }[]
      >`SELECT active FROM "Stock" WHERE id=${o.stockId}::uuid FOR SHARE`;
      if (!stock.active) {
        await cancel(tx, r, o, events);
        await tx.order.update({
          where: { id: o.id },
          data: { reason: "Instrument disabled" },
        });
        continue;
      }
    }
    const p = quotes.get(o.stockId)!;
    if (eligible(o.side, o.type, p, o.price!)) {
      await release(tx, o);
      await fill(tx, r, o, p, events);
    }
  }
  if (closing || r.minute === 365) {
    for (const h of await tx.holding.findMany({
      where: { runId, product: "INTRADAY", qty: { gt: 0 } },
    })) {
      const o = await tx.order.create({
        data: {
          runId,
          stockId: h.stockId,
          qty: h.qty,
          product: h.product,
          key: randomUUID(),
          side: "SELL",
          type: "MARKET",
        },
      });
      await tx.orderEvent.create({ data: { orderId: o.id, status: o.status } });
      await fill(tx, r, o, quotes.get(h.stockId)!, events);
      await notice(
        tx,
        r,
        events,
        closing
          ? "Intraday square-off at challenge close"
          : "Intraday square-off at 15:20 IST",
      );
    }
  }
}
