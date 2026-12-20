import { Prisma, type Run } from "@prisma/client";
import {
  aggregate,
  series,
  limits,
  type Bar,
} from "../../../../packages/engine/simulation";
import { capital, chartTime } from "../../../../packages/shared";
import { check, db, type Tx } from "../config";
export const stockList = (tx: Tx) =>
  tx.stock.findMany({ include: { sector: true }, orderBy: { symbol: "asc" } });
export function expose(r: Run) {
  return {
    id: r.id,
    name: r.name,
    minute: r.minute,
    day: r.day,
    playing: r.playing,
    speed: r.speed,
    datasetId: r.datasetId,
    challengeId: r.challengeId,
    seq: r.seq,
    scenarioId: r.scenarioId,
  };
}
export async function owned(tx: Tx, userId: string, id: string, lock = false) {
  if (lock)
    await tx.$queryRaw`SELECT id FROM "Run" WHERE id=${id}::uuid AND "userId"=${userId}::uuid FOR UPDATE`;
  const r = await tx.run.findFirst({ where: { id, userId } });
  check(r, "Session not found", 404);
  return r;
}
export async function insert(
  tx: Tx,
  rows: Bar[],
  owner: { runId: string } | { datasetId: string },
) {
  for (let i = 0; i < rows.length; i += 1000)
    await tx.candle.createMany({
      data: rows.slice(i, i + 1000).map((c) => ({ ...c, ...owner })),
    });
}
export async function bars(tx: Tx, r: Run, stockId?: string) {
  return tx.candle.findMany({
    where: {
      ...(r.datasetId ? { datasetId: r.datasetId } : { runId: r.id }),
      stockId,
      OR: [
        {
          day: { lt: r.day },
          ...(!stockId ? { day: r.day - 1, minute: 374 } : {}),
        },
        { day: r.day, minute: { lte: r.minute } },
      ],
    },
    orderBy: [{ day: "asc" }, { minute: "asc" }],
    select: {
      day: true,
      stockId: true,
      minute: true,
      time: true,
      open: true,
      high: true,
      low: true,
      close: true,
      volume: true,
    },
  });
}
type Summary = Pick<
  Bar,
  "stockId" | "open" | "high" | "low" | "close" | "volume"
> & { spark: bigint[] };
async function marketForRun(tx: Tx, r: Run) {
  // Aggregate inside the visible prefix. A full day returns 50 summaries instead of 18,750 bars.
  const source = r.datasetId
    ? Prisma.sql`"datasetId"=${r.datasetId}::uuid`
    : Prisma.sql`"runId"=${r.id}::uuid`;
  const last = Math.min(374, r.minute);
  const stride = Math.max(1, Math.floor((last + 1) / 52));
  const summaries = await tx.$queryRaw<Summary[]>`
    SELECT "stockId", (array_agg(open ORDER BY minute))[1] AS open,
      max(high) AS high, min(low) AS low,
      (array_agg(close ORDER BY minute DESC))[1] AS close,
      sum(volume)::integer AS volume,
      array_agg(close ORDER BY minute) FILTER (WHERE minute % ${stride} = 0 OR minute = ${last}) AS spark
    FROM "Candle" WHERE ${source} AND day=${r.day} AND minute<=${last}
    GROUP BY "stockId"`;
  const refs = r.day
    ? await tx.candle.findMany({
        where: { runId: r.id, day: r.day - 1, minute: 374 },
        select: { stockId: true, close: true },
      })
    : [];
  return marketSummary(await stockList(tx), summaries, refs);
}

export function overview(
  stocks: Awaited<ReturnType<typeof stockList>>,
  rows: Bar[],
  day = 0,
) {
  const groups = Object.groupBy(rows, (b) => b.stockId);
  const summaries = Object.values(groups).flatMap((group) => {
    const today = group!.filter((b) => b.day === day);
    if (!today.length) return [];
    const stride = Math.max(1, Math.floor(today.length / 52));
    return [
      {
        ...aggregate(today, 375)[0],
        spark: today
          .filter((_, i) => i % stride === 0 || i === today.length - 1)
          .map((b) => b.close),
      },
    ];
  });
  return marketSummary(
    stocks,
    summaries,
    rows.filter((b) => b.day === day - 1 && b.minute === 374),
  );
}
function marketSummary(
  stocks: Awaited<ReturnType<typeof stockList>>,
  summaries: Summary[],
  refs: Pick<Bar, "stockId" | "close">[],
) {
  const byId = new Map(summaries.map((row) => [row.stockId, row]));
  const previous = new Map(refs.map((row) => [row.stockId, row.close]));
  const quotes = stocks.map((s) => {
    const c = byId.get(s.id),
      p = previous.get(s.id) ?? s.base,
      close = c?.close ?? p;
    return {
      ...s,
      sector: s.sector.name,
      previous: p,
      open: c?.open ?? p,
      high: c?.high ?? p,
      low: c?.low ?? p,
      close,
      volume: c?.volume ?? 0,
      change: close - p,
      pct: (Number(close - p) / Number(p)) * 100,
      ...limits(p, s.tick),
      spark: [p, ...(c?.spark ?? [])].map(Number),
    };
  });
  const sectors = Object.entries(Object.groupBy(quotes, (q) => q.sector)).map(
    ([name, v]) => ({
      name,
      pct: v!.reduce((a, s) => a + s.pct, 0) / v!.length,
    }),
  );
  const indices = ["SIM 50", "SIM Banking", "SIM Technology", "SIM Midcap"].map(
    (name, i) => {
      const list = quotes.filter(
        (q) =>
          !i ||
          (i === 1
            ? q.sector === "Banking"
            : i === 2
              ? q.sector === "Information Technology"
              : q.cap === "Mid"),
      );
      const spark = list[0].spark.map(
        (_, j) =>
          list.reduce((a, s) => a + s.spark[j] / Number(s.previous), 0) /
          list.length,
      );
      return {
        name,
        spark,
        pct: (spark.at(-1)! - 1) * 100,
        value: spark.at(-1)! * [24500, 51200, 35800, 16400][i],
      };
    },
  );
  return { stocks: quotes, indices, sectors };
}
export async function snapshot(tx: Tx, r: Run) {
  const runId = r.id,
    where = { runId };
  const market = await marketForRun(tx, r);
  const byId = new Map(market.stocks.map((s) => [s.id, s]));
  const wallet = await tx.wallet.findUniqueOrThrow({ where: { runId } });
  const holdings = (
    await tx.holding.findMany({ where: { runId, qty: { gt: 0 } } })
  ).map((h) => {
    const s = byId.get(h.stockId)!;
    return {
      ...h,
      name: s.name,
      sector: s.sector,
      symbol: s.symbol,
      close: s.close,
      value: BigInt(h.qty) * s.close,
    };
  });
  const invested = holdings.reduce((a, h) => a + h.cost, 0n),
    marketValue = holdings.reduce((a, h) => a + h.value, 0n),
    equity = marketValue + wallet.cash;
  const history = await tx.snapshot.findMany({
    where,
    orderBy: { time: "asc" },
    select: { equity: true, time: true },
  });
  const time = chartTime(r.day, r.minute),
    today =
      equity -
      (history.findLast((h) => h.time < chartTime(r.day, 0))?.equity ??
        BigInt(capital));
  const options = { where, orderBy: { createdAt: "desc" as const }, take: 500 };
  const trades = (await tx.trade.findMany(options)).map((t) => ({
    ...t,
    symbol: byId.get(t.stockId)!.symbol,
  }));
  // The recent activity limit must never hide an outstanding reservation.
  const recent = await tx.order.findMany(options);
  const olderOpen =
    recent.length === options.take
      ? await tx.order.findMany({
          where: {
            runId,
            status: "OPEN",
            id: { notIn: recent.map((o) => o.id) },
          },
          orderBy: options.orderBy,
        })
      : [];
  const orders = [...recent, ...olderOpen].map((t) => ({
    ...t,
    symbol: byId.get(t.stockId)!.symbol,
  }));
  const ledger = await tx.ledger.findMany({
    ...options,
    where: { walletId: wallet.id },
  });
  return {
    ...market,
    run: expose(r),
    status:
      r.minute < 0
        ? "Pre-market"
        : r.minute >= 375
          ? "Closed"
          : r.playing
            ? "Open"
            : "Paused",
    time,
    rates: r.rates,
    history,
    holdings,
    wallet,
    invested,
    marketValue,
    available: wallet.cash - wallet.reserved,
    equity,
    today,
    orders,
    trades,
    ledger,
  };
}
let previewCache: (ReturnType<typeof overview> & { rows: Bar[] }) | undefined;
export async function preview(symbol: string, interval: number) {
  if (!previewCache) {
    const stocks = await stockList(db),
      rows = series(
        stocks,
        { name: "Normal", drift: 0.0001, noise: 1 },
        72,
        94,
      );
    previewCache = { ...overview(stocks, rows), rows };
  }
  const s = previewCache.stocks.find((q) => q.symbol === symbol);
  check(s, "Unknown symbol", 404);
  return {
    ...s,
    indices: previewCache.indices,
    movers: previewCache.stocks
      .filter((s) => s.active)
      .map(({ symbol, close, pct, volume, spark }) => ({
        symbol,
        close,
        pct,
        volume,
        spark,
      })),
    candles: aggregate(
      previewCache.rows.filter((c) => c.stockId === s.id),
      interval,
    ),
  };
}
