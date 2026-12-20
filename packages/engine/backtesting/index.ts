import { z } from "zod";
import { indicator, type Sample } from "../indicators";
import { settlement } from "../accounting";
export const strategy = z
  .object({
    symbol: z.string().regex(/^[A-Z]{2,15}$/),
    datasetId: z.uuid(),
    name: z.enum(["SMA", "EMA", "MACD", "RSI", "Bollinger"]),
    capital: z.int().positive().max(1e10),
    fast: z.int().min(2).max(100),
    slow: z.int().min(3).max(150),
    qty: z.int().positive().max(100000),
    stop: z.number().positive().max(100),
    target: z.number().positive().max(100),
    brokerage: z.int().min(0).max(100),
    slippage: z.int().min(0).max(100),
  })
  .refine((v) => v.fast < v.slow, "Slow period must exceed fast period");
export type Point = { time: string; equity: number };
export function stats(history: Point[], profits: number[], opening = 0) {
  let peak = opening,
    maxDrawdown = 0,
    wins = 0,
    losses = 0,
    winningStreak = 0,
    losingStreak = 0;
  const curve = history.map((p) => {
    peak = Math.max(peak, p.equity);
    const drawdown = peak ? ((peak - p.equity) / peak) * 100 : 0;
    maxDrawdown = Math.max(maxDrawdown, drawdown);
    return { ...p, drawdown, decline: peak - p.equity };
  });
  for (const n of profits) {
    wins = n > 0 ? wins + 1 : 0;
    losses = n < 0 ? losses + 1 : 0;
    winningStreak = Math.max(wins, winningStreak);
    losingStreak = Math.max(losses, losingStreak);
  }
  const w = profits.filter((n) => n > 0),
    l = profits.filter((n) => n < 0),
    sum = (x: number[]) => x.reduce((a, b) => a + b, 0),
    avg = (x: number[]) => sum(x) / (x.length || 1);
  return {
    curve,
    closed: profits.length,
    wins: w.length,
    losses: l.length,
    winRate: (w.length / (profits.length || 1)) * 100,
    avgWin: avg(w),
    avgLoss: avg(l),
    best: profits.reduce((best, v) => Math.max(best, v), profits[0] ?? 0),
    worst: profits.reduce((worst, v) => Math.min(worst, v), profits[0] ?? 0),
    expectancy: avg(profits),
    factor: l.length ? sum(w) / -sum(l) : null,
    reward: l.length ? avg(w) / -avg(l) : null,
    maxDrawdown,
    winningStreak,
    losingStreak,
  };
}
export function backtest(
  c: (Sample & { open: number })[],
  v: z.infer<typeof strategy>,
) {
  const [a, b] = indicator(c, v.name, v.fast, v.slow);
  let cash = BigInt(v.capital),
    cost = 0n,
    held = 0,
    next = "",
    entry = 0,
    charges = 0;
  const trades = [],
    history: Point[] = [],
    profits: number[] = [];
  for (const [i, bar] of c.entries()) {
    // A signal at close cannot participate until the following open.
    if (next) {
      const price =
        (BigInt(bar.open) *
          BigInt(10000 + (next === "BUY" ? 1 : -1) * v.slippage) +
          5000n) /
        10000n;
      const fill = settlement(next, price, v.qty, held, cost, [v.brokerage]);
      if (cash + fill.delta >= 0n) {
        cash += fill.delta;
        cost = fill.cost;
        held = fill.qty;
        entry = Number(price);
        charges += Number(fill.fee);
        if (!held) profits.push(Number(fill.profit));
        trades.push({
          time: bar.time,
          side: next,
          price: entry,
          qty: v.qty,
          fee: Number(fill.fee),
          profit: Number(fill.profit),
        });
      }
      next = "";
    }
    history.push({
      time: bar.time,
      equity: Number(cash + BigInt(held) * BigInt(bar.close)),
    });
    const buy =
      v.name === "RSI"
        ? a[i] < 30
        : v.name === "Bollinger"
          ? bar.close / 100 < a[i]
          : a[i] > b[i] && a[i - 1] <= b[i - 1];
    const sell =
      v.name === "RSI"
        ? a[i] > 70
        : v.name === "Bollinger"
          ? bar.close / 100 > b[i]
          : a[i] < b[i] && a[i - 1] >= b[i - 1];
    if (!held && buy) next = "BUY";
    if (
      held &&
      (sell ||
        // Subtract integer paise first, so exact decimal targets trigger.
        ((entry - bar.close) * 100) / entry >= v.stop ||
        ((bar.close - entry) * 100) / entry >= v.target)
    )
      next = "SELL";
  }
  const final = history.at(-1)!.equity;
  return {
    ...stats(history, profits, v.capital),
    initial: v.capital,
    final,
    returnPct: (final / v.capital - 1) * 100,
    charges,
    trades,
    benchmark: (c.at(-1)!.close / c[0].open - 1) * 100,
  };
}
