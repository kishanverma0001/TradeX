export type Sample = {
  close: number;
  high: number;
  low: number;
  volume: number;
  time: string;
};
export const names = ["SMA", "EMA", "RSI", "MACD", "Bollinger", "VWAP"];
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
export function sma(x: number[], n: number) {
  return x.map((_, i) =>
    i + 1 < n ? NaN : sum(x.slice(i + 1 - n, i + 1)) / n,
  );
}
export function ema(x: number[], n: number) {
  let last = NaN;
  return x.map((v, i) => {
    if (!Number.isFinite(v) || i < n - 1) return NaN;
    last = Number.isFinite(last)
      ? last + ((v - last) * 2) / (n + 1)
      : sum(x.slice(i + 1 - n, i + 1)) / n;
    return last;
  });
}
export function indicator(c: Sample[], name: string, n = 14, slow = 26) {
  const x = c.map((v) => v.close / 100);
  if (name === "VWAP") {
    let cash = 0,
      vol = 0;
    return [
      c.map((b, i) => {
        if (i && b.time.slice(0, 10) !== c[i - 1].time.slice(0, 10)) {
          cash = 0;
          vol = 0;
        }
        cash += ((b.high + b.low + b.close) * b.volume) / 300;
        vol += b.volume;
        return cash / vol;
      }),
    ];
  }
  if (name === "RSI") {
    let gain = 0,
      loss = 0;
    return [
      x.map((v, i) => {
        if (!i) return NaN;
        const d = v - x[i - 1],
          g = Math.max(d, 0),
          l = Math.max(-d, 0);
        gain = i <= n ? gain + g / n : (gain * (n - 1) + g) / n;
        loss = i <= n ? loss + l / n : (loss * (n - 1) + l) / n;
        return i < n
          ? NaN
          : !loss
            ? gain
              ? 100
              : 50
            : 100 - 100 / (1 + gain / loss);
      }),
    ];
  }
  if (name === "MACD") {
    const slowE = ema(x, slow),
      diff = ema(x, n).map((v, i) => v - slowE[i]);
    return [diff, ema(diff, 9)];
  }
  if (name === "Bollinger") {
    const mean = sma(x, n),
      sd = mean.map((v, i) =>
        Math.sqrt(sum(x.slice(i + 1 - n, i + 1).map((a) => (a - v) ** 2)) / n),
      );
    return [
      mean.map((v, i) => v - 2 * sd[i]),
      mean.map((v, i) => v + 2 * sd[i]),
      mean,
    ];
  }
  const calc = name === "SMA" ? sma : ema;
  return [calc(x, n), calc(x, slow)];
}
