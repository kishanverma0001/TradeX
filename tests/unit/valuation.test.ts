import { test, expect } from "vitest";
import { settlement, fees } from "../../packages/engine/accounting";
import { limits } from "../../packages/engine/simulation";
test("multiple lots and fees reconcile realised and unrealised values", () => {
  const a = settlement("BUY", 12505n, 4, 0, 0n);
  const b = settlement("BUY", 13255n, 3, a.qty, a.cost);
  const c = settlement("SELL", 14900n, 2, b.qty, b.cost);
  const cash = 100000000n + a.delta + b.delta + c.delta;
  const value = BigInt(c.qty) * 13220n;
  const unrealised = value - c.cost;
  expect(cash + value - 100000000n).toBe(c.profit + unrealised);
  expect(b.cost).toBe(89830n);
  expect(fees(1000000n, [5, 2, 1, 1, 1]).fee).toBe(1000n);
  expect(limits(10005n, 5)).toEqual({ lower: 8005n, upper: 12005n });
});
