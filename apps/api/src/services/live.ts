import { match } from "./trading";
import type { Run } from "@prisma/client";
import { type Tx, db, check, json } from "../config";
import { chartTime, capital } from "../../../../packages/shared";
import { candle } from "../../../../packages/engine/simulation";
import { owned, stockList, insert } from "./market";
export type EventMap = Record<string, unknown> & {
  batch?: { name: string; data: unknown }[];
};
// State changes collapse to the final snapshot. Fills, notices and alerts are individual events.
export function enqueue(events: EventMap, name: string, data: unknown) {
  (events.batch ??= []).push({ name, data });
}
export function unpack({ batch = [], ...state }: EventMap) {
  return [
    ...batch,
    ...Object.entries(state).map(([name, data]) => ({ name, data })),
  ];
}
export async function notice(
  tx: Tx,
  r: Run,
  events: EventMap,
  message: string,
) {
  if (!(await tx.profile.findUnique({ where: { userId: r.userId } }))?.notify)
    return;
  const n = await tx.notification.create({
    data: { userId: r.userId, runId: r.id, message },
  });
  enqueue(events, "notification:new", n);
}
export async function publish(tx: Tx, r: Run, events: EventMap) {
  if ("wallet:update" in events)
    events["wallet:update"] = await tx.wallet.findUniqueOrThrow({
      where: { runId: r.id },
    });
  const { seq } = await tx.run.update({
    where: { id: r.id },
    data: { seq: { increment: 1 } },
  });
  await tx.outbox.create({
    data: {
      runId: r.id,
      seq,
      events: json({
        ...events,
        "simulation:status": { minute: r.minute, playing: r.playing },
      }),
    },
  });
}
export async function prices(tx: Tx, r: Run, minute = r.minute, day = r.day) {
  const rows = await tx.candle.findMany({
    where: {
      ...(r.datasetId ? { datasetId: r.datasetId } : { runId: r.id }),
      day,
      minute,
    },
    select: { stockId: true, close: true },
  });
  return new Map(rows.map((s) => [s.stockId, s.close]));
}
export async function mark(tx: Tx, r: Run, map: Map<string, bigint>) {
  const runId = r.id,
    time = chartTime(r.day, r.minute);
  const wallet = await tx.wallet.findUniqueOrThrow({ where: { runId } });
  const hs = await tx.holding.findMany({ where: { runId, qty: { gt: 0 } } });
  const equity = hs.reduce(
    (v, h) => v + BigInt(h.qty) * map.get(h.stockId)!,
    wallet.cash,
  );
  await tx.snapshot.upsert({
    where: { runId_time: { runId, time } },
    create: { runId, time, equity },
    update: { equity },
  });
  return equity;
}
// Close against the last published market, without generating future prices.
export async function closeContestRun(tx: Tx, userId: string, runId: string) {
  const r = await owned(tx, userId, runId, true);
  if (!r.challengeId || r.minute >= 375) return;
  const events: EventMap = {};
  if (r.minute >= 0) {
    const quotes = await prices(tx, r);
    await match(tx, r, quotes, events, true);
    events["portfolio:update"] = { equity: await mark(tx, r, quotes) };
  }
  const closed = await tx.run.update({
    where: { id: r.id },
    data: { minute: 375, playing: false },
  });
  await notice(tx, closed, events, "Trading challenge closed by administrator");
  await publish(tx, closed, events);
}

export async function advance(
  userId: string,
  id: string,
  action = "tick",
  speed?: number,
) {
  return db.$transaction(async (tx) => {
    const r = await owned(tx, userId, id, true),
      events: EventMap = {};
    const contest = r.challengeId
      ? await tx.challenge.findUniqueOrThrow({ where: { id: r.challengeId } })
      : null;
    check(
      !contest || action === "tick",
      "The server controls competition time",
    );
    if (
      action === "tick" &&
      (!r.playing ||
        (!contest && Date.now() - r.lastTick.getTime() < 5000 / r.speed))
    )
      return;
    if (action === "nextDay") {
      check(
        r.minute === 375 && !r.datasetId,
        "Complete the practice day first",
      );
      r.day++;
      r.minute = -15;
      r.playing = true;
    } else if (action === "pause") r.playing = false;
    else if (action === "play") {
      check(r.minute < 375, "Session ended");
      r.playing = true;
    } else if (action === "speed") r.speed = speed!;
    else {
      check(r.minute < 375, "Session ended");
      if (action === "step") r.playing = false;
      if (
        contest &&
        Date.now() <
          contest.start.getTime() +
            ((r.minute + 1) / 375) *
              (contest.end.getTime() - contest.start.getTime())
      )
        return;
      r.minute++;
      if (r.minute === 0) await notice(tx, r, events, "Market opened");
      if (r.minute === 375) {
        r.playing = false;
        await notice(tx, r, events, "Market closed");
        if (contest) await notice(tx, r, events, "Trading challenge completed");
      }
      if (r.minute >= 0) {
        const stocks = await stockList(tx),
          scenario = await tx.scenario.findUniqueOrThrow({
            where: { id: r.scenarioId },
          });
        const refs = r.day
          ? await prices(tx, r, 374, r.day - 1)
          : new Map<string, bigint>();
        const prior = await prices(tx, r, r.minute - 1);
        if (!r.datasetId && r.minute < 375) {
          const news = contest
            ? []
            : await tx.marketEvent.findMany({ where: { minute: r.minute } });
          for (const event of news) await notice(tx, r, events, event.title);
          await insert(
            tx,
            stocks.map((s) => {
              const p = refs.get(s.id) ?? s.base;
              return candle(
                s,
                scenario,
                r.seed,
                r.day,
                r.minute,
                prior.get(s.id) ?? p,
                p,
                news,
              );
            }),
            { runId: id },
          );
        }
        const quotes = await prices(tx, r, Math.min(r.minute, 374));
        const updates = Object.fromEntries(quotes);
        events["market:update"] = updates;
        events["stock:price"] = updates;
        if (r.minute < 375) {
          const candles = await tx.candle.findMany({
            where: {
              ...(r.datasetId ? { datasetId: r.datasetId } : { runId: id }),
              day: r.day,
              minute: r.minute,
            },
            select: {
              stockId: true,
              open: true,
              high: true,
              low: true,
              close: true,
              time: true,
              volume: true,
            },
          });
          events["candle:update"] = candles;
        }
        if (r.minute > 0) events["candle:closed"] = r.minute - 1;
        await match(tx, r, quotes, events);
        const equity = await mark(tx, r, quotes);
        events["portfolio:update"] = { equity };
        const alerts = await tx.alert.findMany({
          where: { runId: id, fired: false },
        });
        for (const a of alerts) {
          const s = stocks.find((v) => v.id === a.stockId),
            p = quotes.get(a.stockId!)!,
            base = s ? (refs.get(s.id) ?? s.base) : BigInt(capital);
          const recordedPeak =
            a.type === "DRAWDOWN"
              ? (
                  await tx.snapshot.aggregate({
                    _max: { equity: true },
                    where: { runId: id },
                  })
                )._max.equity!
              : base;
          const peak = recordedPeak > base ? recordedPeak : base;
          if (
            a.type === "ABOVE"
              ? p >= a.level
              : a.type === "BELOW"
                ? p <= a.level
                : a.type === "MOVE"
                  ? (p > base ? p - base : base - p) * 10000n >= base * a.level
                  : (peak - equity) * 10000n >= peak * a.level
          ) {
            await tx.alert.update({
              where: { id: a.id },
              data: { fired: true },
            });
            enqueue(events, "alert:triggered", a.id);
            await notice(
              tx,
              r,
              events,
              (s?.symbol || "Portfolio") + " " + a.type + " alert triggered",
            );
          }
        }
      }
    }
    await tx.run.update({
      where: { id },
      data: {
        minute: r.minute,
        day: r.day,
        speed: r.speed,
        playing: r.playing,
        // Keep fractional interval remainder without fast-forwarding an idle practice session.
        lastTick:
          action === "tick" && !contest
            ? new Date(
                Math.max(
                  Date.now() - 5000 / r.speed,
                  r.lastTick.getTime() + 5000 / r.speed,
                ),
              )
            : new Date(),
      },
    });
    events["simulation:time"] = chartTime(r.day, r.minute);
    await publish(tx, r, events);
  });
}
