import { chartTime } from "../../shared";
export type Instrument = {
  symbol: string;
  id: string;
  sectorId: string;
  sector?: { name: string };
  base: bigint;
  tick: number;
  volatility: number;
};
export type Bar = {
  day: number;
  minute: number;
  stockId: string;
  time: Date;
  open: bigint;
  high: bigint;
  low: bigint;
  close: bigint;
  volume: number;
};
type Event = {
  stockId: string | null;
  sectorId: string | null;
  minute: number;
  impact: number;
};
// Key each innovation by factor and minute. Symbol order and reconnects cannot change the path.
function shock(key: string) {
  let x = 2166136261;
  for (const c of key) x = Math.imul(x ^ c.charCodeAt(0), 16777619);
  let n = 0;
  for (let i = 0; i < 6; i++) {
    x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
    n += (x >>> 0) / 4294967296;
  }
  return (n - 3) * Math.SQRT2;
}
export function limits(base: bigint, tick: number) {
  const t = BigInt(tick);
  return {
    lower: ((base * 8n + 10n * t - 1n) / (10n * t)) * t,
    upper: ((base * 12n) / (10n * t)) * t,
  };
}
export function candle(
  stock: Instrument,
  scenario: { name: string; noise: number; drift: number },
  seed: number,
  day: number,
  minute: number,
  previous: bigint,
  reference: bigint,
  events: Event[] = [],
): Bar {
  const key = seed + "/" + day + "/" + minute + "/",
    global = shock(key + "market"),
    sector = shock(key + (stock.sector?.name ?? stock.sectorId)),
    own = shock(key + stock.symbol);
  const sentiment =
    shock(seed + "." + day + "." + Math.floor(minute / 35)) * 0.00015;
  const trend = 0.00018 * Math.sin((minute + seed) / 14);
  const revert =
    Math.log(Number(reference) / Number(previous)) *
    (scenario.name === "Sideways" ? 0.06 : 0.004);
  const impact =
    events.reduce(
      (v, e) =>
        v +
        (e.minute === minute &&
        (e.stockId === stock.id || e.sectorId === stock.sectorId)
          ? e.impact / 100
          : 0),
      0,
    ) +
    (scenario.name === "Corporate announcement" &&
    minute === 100 &&
    stock.symbol === "NILA"
      ? 0.06
      : 0);
  const movement =
    scenario.drift +
    trend +
    sentiment +
    revert +
    scenario.noise *
      (global * 0.0008 + sector * 0.001 + stock.volatility * own);
  const { lower, upper } = limits(reference, stock.tick);
  const round = (x: number) =>
    BigInt(
      Math.max(
        Number(lower),
        Math.min(Number(upper), Math.round(x / stock.tick) * stock.tick),
      ),
    );
  const open = round(Number(previous) * Math.exp(impact)),
    close = round(Number(open) * Math.exp(movement));
  const wick = Math.abs(shock(key + "wick" + stock.symbol)) * stock.volatility;
  return {
    open,
    close,
    high: round(Number(open > close ? open : close) * (1 + wick * 0.65)),
    low: round(Number(open < close ? open : close) * (1 - wick * 0.8)),
    time: chartTime(day, minute),
    day,
    minute,
    stockId: stock.id,
    volume: Math.floor(
      (1100 + Math.abs(own) * 1900) * (1 + Math.abs(movement + impact) * 230),
    ),
  };
}
export function series(
  stocks: Instrument[],
  scenario: Parameters<typeof candle>[1],
  seed: number,
  count: number,
  events: Event[] = [],
) {
  const rows: Bar[] = [];
  for (const s of stocks) {
    let p = s.base;
    for (let i = 0; i < count; i++) {
      const c = candle(s, scenario, seed, 0, i, p, s.base, events);
      rows.push(c);
      p = c.close;
    }
  }
  return rows;
}
export function aggregate(rows: Bar[], interval: number) {
  const out: Bar[] = [];
  for (const c of rows) {
    const p = out.at(-1);
    if (
      !p ||
      p.day !== c.day ||
      Math.floor(p.minute / interval) !== Math.floor(c.minute / interval)
    )
      out.push({ ...c });
    else {
      p.close = c.close;
      if (c.low < p.low) p.low = c.low;
      if (c.high > p.high) p.high = c.high;
      p.volume += c.volume;
    }
  }
  return out;
}
