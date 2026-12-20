import { test, expect } from "vitest";
import {
  capital,
  money,
  chartTime,
  ist,
  orderSchema,
} from "../../packages/shared";
test("Indian time and money", () => {
  expect(money(capital)).toBe("₹10,00,000.00");
  expect(ist(chartTime(0, 0))).toBe("09:15");
});
test("reject malformed tickets", () => {
  const ticket = {
    symbol: "NILA",
    type: "MARKET",
    product: "DELIVERY",
    side: "BUY",
    qty: 10,
    seq: 1,
  };
  expect(orderSchema.safeParse(ticket).success).toBe(true);
  for (const change of [
    { qty: -1 },
    { qty: 1.1 },
    { symbol: "??" },
    { price: 3 },
    { type: "STOP", price: 50 },
  ])
    expect(orderSchema.safeParse({ ...ticket, ...change }).success).toBe(false);
});
