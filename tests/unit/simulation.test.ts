import { test, expect } from "vitest";
import { aggregate, series } from "../../packages/engine/simulation";
const s = {
  symbol: "NILA",
  sectorId: "Tech",
  id: "1",
  base: 10000n,
  tick: 5,
  volatility: 0.01,
};
test("375 bounded, reproducible minute candles with valid OHLC", () => {
  const make = () =>
    series([s], { name: "Normal", noise: 2, drift: 0 }, 37, 375);
  const rows = make();
  expect(rows).toEqual(make());
  expect(
    rows.every(
      (c) =>
        c.low >= 8000n &&
        c.high <= 12000n &&
        c.close % 5n === 0n &&
        c.low <= c.open &&
        c.low <= c.close &&
        c.high >= c.open &&
        c.high >= c.close,
    ),
  ).toBe(true);
  expect(aggregate(rows, 5)).toHaveLength(75);
  expect(aggregate(rows, 375)[0].close).toBe(rows[374].close);
});
