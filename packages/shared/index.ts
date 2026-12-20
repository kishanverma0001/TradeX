import { z } from "zod";
export const capital = 100000000;
export const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const password = z.string().min(10).max(128);
export const name = z.string().trim().min(2).max(48);
export const login = z.object({
  email,
  password,
  remember: z.boolean().optional(),
});
export const register = login
  .extend({ name, terms: z.literal(true), confirm: z.string() })
  .refine((v) => v.password === v.confirm, {
    message: "Passwords must match",
    path: ["confirm"],
  });
export const symbol = z.string().regex(/^[A-Z]{2,15}$/);
export const orderSchema = z
  .object({
    symbol,
    side: z.enum(["BUY", "SELL"]),
    type: z.enum(["MARKET", "LIMIT", "STOP"]),
    product: z.enum(["DELIVERY", "INTRADAY"]),
    qty: z.int().min(1).max(1000000),
    price: z.int().positive().max(1e10).optional(),
    seq: z.int().nonnegative(),
    expectedQuote: z.int().positive().optional(),
  })
  .strict()
  .refine(
    (o) =>
      o.type === "MARKET"
        ? o.price === undefined
        : !!o.price && !(o.type === "STOP" && o.side === "BUY"),
    "Specify a valid limit or sell trigger",
  );
export type Ticket = z.infer<typeof orderSchema>;
export const intervals = [1, 5, 15, 30, 60, 375];
export const chartTime = (day: number, minute: number) =>
  new Date(Date.UTC(2026, 0, 5 + day, 3, 45 + minute));
export const money = (p: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
  }).format(p / 100);
export const ist = (date: string | Date, day = false) =>
  new Date(date).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    ...(day ? { month: "short", day: "numeric" } : {}),
  });
export const percent = (n: number) => (n > 0 ? "+" : "") + n.toFixed(2) + "%";
export const feeNames = ["Brokerage", "STT", "GST", "Stamp duty", "Other"];
export const routes = [
  "Dashboard",
  "Markets",
  "Trading Terminal",
  "Watchlist",
  "Portfolio",
  "Holdings",
  "Positions",
  "Orders",
  "Trade History",
  "Funds",
  "Market Replay",
  "Strategy Backtesting",
  "Trading Journal",
  "Analytics",
  "Risk Calculator",
  "Trading Challenges",
  "Leaderboard",
  "Notifications",
  "Settings",
  "Help",
  "Admin Panel",
];
export const pathFor = (title: string) =>
  "/app/" + title.toLowerCase().replaceAll(" ", "-");
