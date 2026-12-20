export function fees(value: bigint, rates: number[] = [5, 0, 0, 0, 0]) {
  // Each component is rounded to the nearest paise before summation.
  const breakdown = rates.map(
    (rate) => (value * BigInt(rate) + 5000n) / 10000n,
  );
  return { breakdown, fee: breakdown.reduce((a, v) => a + v, 0n) };
}
export function settlement(
  side: string,
  price: bigint,
  qty: number,
  held: number,
  cost: bigint,
  rates?: number[],
) {
  const gross = price * BigInt(qty),
    { fee, breakdown } = fees(gross, rates);
  if (side === "BUY")
    return {
      delta: -gross - fee,
      qty: held + qty,
      cost: cost + gross + fee,
      profit: 0n,
      fee,
      breakdown,
    };
  if (qty > held || qty < 1) throw Error("Insufficient shares");
  // Allocate the remaining acquisition cost proportionally. Final sale consumes all residual paise.
  const allocated =
    (cost * BigInt(qty) + BigInt(Math.floor(held / 2))) / BigInt(held);
  return {
    delta: gross - fee,
    qty: held - qty,
    cost: cost - allocated,
    profit: gross - fee - allocated,
    fee,
    breakdown,
  };
}
