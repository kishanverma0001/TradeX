import { z } from "zod";
const amount = z.number().positive().max(1e9).multipleOf(0.01);
export const riskInputs = z
  .object({
    capital: amount,
    risk: amount.max(100),
    entry: amount,
    stop: amount,
    target: amount,
    charges: z.number().min(0).max(1e9).multipleOf(0.01),
  })
  .refine(
    (v) => v.stop < v.entry && v.target > v.entry && v.charges <= v.capital,
    "Use a stop below entry, a target above entry and affordable fees.",
  );
export function size(v: z.infer<typeof riskInputs>) {
  const { capital, risk, entry, stop, target, charges } = riskInputs.parse(v);
  // Integer paise and basis points avoid a one-share error at exact decimal boundaries.
  const paise = (rupees: number) => BigInt(Math.round(rupees * 100));
  const riskScaled = paise(capital) * paise(risk);
  const distance = paise(entry) - paise(stop);
  const affordable = (paise(capital) - paise(charges)) / paise(entry);
  const planned = riskScaled / (10000n * distance);
  const qty = Number(affordable < planned ? affordable : planned);
  const budget = Number(riskScaled) / 1e6,
    unit = Number(distance) / 100;
  const reward = paise(target) - paise(entry);
  return {
    budget,
    unit,
    qty,
    required: Number(BigInt(qty) * paise(entry) + paise(charges)) / 100,
    loss: Number(BigInt(qty) * distance) / 100,
    profit: Number(BigInt(qty) * reward) / 100,
    ratio: Number(reward) / Number(distance),
  };
}
