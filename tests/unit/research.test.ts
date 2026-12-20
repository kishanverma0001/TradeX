import { expect, test } from "vitest";
import { size } from "../../packages/engine/risk";
import { stats, backtest } from "../../packages/engine/backtesting";
import { indicator } from "../../packages/engine/indicators";
const bars = Array.from({ length: 60 }, (_, i) => ({
  time: String(i),
  open: 10000,
  close: 10000 + (i > 15 ? 100 : -100) * i,
  high: 20000,
  low: 1000,
  volume: 100,
}));
test("position affordability", () =>
  expect(
    size({
      capital: 1000,
      risk: 10,
      entry: 100,
      stop: 95,
      target: 110,
      charges: 5,
    }),
  ).toMatchObject({ qty: 9, ratio: 2 }));
test("peak drawdown", () =>
  expect(
    stats(
      [100, 150, 75].map((equity) => ({ equity, time: "" })),
      [10, -20],
    ),
  ).toMatchObject({ maxDrawdown: 50, factor: 0.5 }));
test("indicators and next open execution", () => {
  expect(indicator(bars, "SMA", 3)[0][2]).toBe(99);
  expect(indicator(bars, "RSI", 3)[0][3]).toBe(0);
  for (const name of ["Bollinger", "EMA", "MACD", "VWAP"])
    expect(Number.isFinite(indicator(bars, name)[0].at(-1))).toBe(true);
  const result = backtest(bars, {
    symbol: "NILA",
    datasetId: "",
    name: "RSI",
    qty: 5,
    fast: 3,
    slow: 7,
    brokerage: 5,
    slippage: 0,
    capital: 1000000,
    stop: 5,
    target: 20,
  });
  expect(result.trades[0].time).toBe("4");
  expect(result.charges).toBeGreaterThan(0);
});
test("decimal boundaries use exact paise, even with a ten-paise stop", () => {
  const v = {
    capital: 10000,
    risk: 0.09,
    entry: 100.2,
    stop: 100.1,
    target: 100.4,
    charges: 1,
  };
  expect(size(v)).toMatchObject({
    qty: 90,
    loss: 9,
    profit: 18,
    budget: 9,
    ratio: 2,
  });
  expect(() => size({ ...v, stop: 100.111 })).toThrow();
});
test("a loss on the first candle counts toward drawdown", () => {
  expect(stats([{ time: "first", equity: 91 }], [], 100).maxDrawdown).toBe(9);
});
