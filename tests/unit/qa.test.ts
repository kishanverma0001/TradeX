import { expect, test } from "vitest";
import { backtest, stats } from "../../packages/engine/backtesting";
import { fees, settlement } from "../../packages/engine/accounting";
import { indicator } from "../../packages/engine/indicators";
import { series, aggregate, limits } from "../../packages/engine/simulation";
import { intervals } from "../../packages/shared";
test("best and worst exits are actual outcomes even in one-sided sessions", () => {
  expect(stats([], [-121, -18])).toMatchObject({ best: -18, worst: -121 });
  expect(stats([], [91, 140])).toMatchObject({ best: 140, worst: 91 });
  expect(stats([], [-2, 0, 2])).toMatchObject({
    best: 2,
    worst: -2,
    closed: 3,
    expectancy: 0,
  });
});
test("backtest takes profit at an exact 12 percent threshold on the next open", () => {
  const bars = [14000, 12000, 10000, 11200, 11300].map((close, i) => ({
    close,
    time: String(i),
    open: i === 4 ? 11300 : 10000,
    high: 14500,
    low: 9900,
    volume: 500,
  }));
  const result = backtest(bars, {
    symbol: "NILA",
    datasetId: "",
    name: "RSI",
    capital: 100000,
    fast: 2,
    slow: 5,
    stop: 5,
    target: 12,
    slippage: 0,
    brokerage: 0,
    qty: 1,
  });
  expect(result.trades.map((t) => [t.time, t.side])).toEqual([
    ["3", "BUY"],
    ["4", "SELL"],
  ]);
  expect(result.final).toBe(101300);
});
test("all five fee components round separately and cost is conserved over staggered exits", () => {
  expect(fees(1000n, [5, 15, 4, 6, 25])).toEqual({
    fee: 7n,
    breakdown: [1n, 2n, 0n, 1n, 3n],
  });
  for (let seed = 1; seed < 100; seed++) {
    let qty = 0,
      cost = 0n,
      cash = 0n,
      pnl = 0n;
    for (const [side, count, price] of [
      ["BUY", seed, 10005],
      ["BUY", 21, 10120],
      ["SELL", 7, 9735],
      ["SELL", seed, 12000],
      ["SELL", 14, 9700],
    ] as const) {
      const x = settlement(
        side,
        BigInt(price),
        count,
        qty,
        cost,
        [5, 2, 3, 1, 2],
      );
      qty = x.qty;
      cost = x.cost;
      cash += x.delta;
      pnl += x.profit;
      expect(cash + cost).toBe(pnl);
    }
    expect([qty, cost, cash]).toEqual([0, 0n, pnl]);
  }
});
test("all supported intervals conserve volume and day boundaries even with a partial last bar", () => {
  const s = {
    id: "one",
    symbol: "NILA",
    sectorId: "a",
    tick: 5,
    base: 10005n,
    volatility: 0.002,
  };
  const rows = series([s], { name: "Normal", noise: 1, drift: 0 }, 42, 375, [
    { minute: 7, stockId: "one", sectorId: null, impact: 15 },
  ]);
  const { upper, lower } = limits(s.base, s.tick);
  for (const b of rows)
    expect(b.low >= lower && b.high <= upper && b.close % 5n === 0n).toBe(true);
  for (const n of intervals) {
    const blocks = aggregate([...rows, { ...rows[0], day: 1 }], n);
    expect(blocks.length).toBe(Math.ceil(375 / n) + 1);
    for (const [i, b] of blocks.slice(0, -1).entries()) {
      const group = rows.slice(i * n, (i + 1) * n);
      expect(b.open).toBe(group[0].open);
      expect(b.close).toBe(group.at(-1)!.close);
      expect(Number(b.high)).toBe(
        Math.max(...group.map((v) => Number(v.high))),
      );
      expect(Number(b.low)).toBe(Math.min(...group.map((v) => Number(v.low))));
      expect(b.volume).toBe(group.reduce((x, y) => x + y.volume, 0));
    }
  }
});
test("indicator values, warmup and daily VWAP reset on controlled inputs", () => {
  const bars = Array.from({ length: 45 }, (_, i) => ({
    close: (i + 1) * 100,
    high: (i + 1) * 100,
    low: (i + 1) * 100,
    time: i === 44 ? "2026-01-06" : "2026-01-05",
    volume: i === 0 ? 3 : 1,
  }));
  const calc = (name: string) => indicator(bars, name, 3, 6);
  expect(calc("SMA")[0].slice(2, 5)).toEqual([2, 3, 4]);
  expect(calc("EMA")[0][10]).toBe(10);
  expect(calc("VWAP")[0][1]).toBe(1.25);
  expect(calc("VWAP")[0][44]).toBe(45);
  expect(calc("MACD")[1][12]).toBeNaN();
  expect(calc("MACD")[1][13]).toBeCloseTo(1.5);
  expect(calc("RSI")[0][4]).toBe(100);
  expect(calc("Bollinger")[0][2]).toBeCloseTo(2 - 2 * Math.sqrt(2 / 3));
});
