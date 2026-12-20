import { test, expect } from "vitest";
import { settlement } from "../../packages/engine/accounting";
import { eligible } from "../../packages/engine/matching";
test("mandatory paise settlement and proportional allocation", () => {
  let cash = 100000000n;
  const a = settlement("BUY", 10000n, 10, 0, 0n);
  cash += a.delta;
  expect(cash).toBe(99899950n);
  const b = settlement("SELL", 11000n, 4, a.qty, a.cost);
  cash += b.delta;
  expect([cash, b.profit, b.qty]).toEqual([99943928n, 3958n, 6]);
  const c = settlement("SELL", 9000n, 6, b.qty, b.cost);
  cash += c.delta;
  expect([cash, c.profit + b.profit, c.qty, c.cost]).toEqual([
    99997901n,
    -2099n,
    0,
    0n,
  ]);
});
test("limit and stop gaps", () => {
  expect(eligible("SELL", "STOP", 80n, 90n)).toBe(true);
  expect(eligible("BUY", "LIMIT", 100n, 99n)).toBe(false);
});
