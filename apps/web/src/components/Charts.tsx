import { useLayoutEffect, useRef, useId } from "react";
import {
  createChart,
  ColorType,
  CandlestickSeries,
  LineSeries,
  HistogramSeries,
  createSeriesMarkers,
  type UTCTimestamp,
  type LogicalRange,
} from "lightweight-charts";
export function Spark({ data }: { data: number[] }) {
  const id = useId(),
    low = Math.min(...data),
    range = Math.max(...data) - low || 1,
    c = data.at(-1)! >= data[0] ? "var(--up)" : "var(--down)";
  const points = data
    .map((v, i) =>
      [(i / (data.length - 1 || 1)) * 100, 32 - (29 * (v - low)) / range].join(
        ",",
      ),
    )
    .join(" ");
  return (
    <svg width="75" viewBox="0 0 100 38" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="100%">
          <stop stopColor={c} stopOpacity=".32" />
          <stop offset="1" stopColor={c} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon
        points={"0,38 " + points + " 100,38"}
        fill={"url(#" + id + ")"}
      />
      <polyline
        points={points}
        stroke={c}
        strokeWidth="1.8"
        fill="none"
        strokeLinejoin="round"
      />
    </svg>
  );
}
export type BarData = {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};
const stamp = (s: string) => (Date.parse(s) / 1000 + 19800) as UTCTimestamp;
export function PriceChart({
  candles,
  line,
  height = 380,
  trades = [],
  pending = [],
  overlays = [],
  onInspect,
}: {
  candles: BarData[];
  onInspect?: (bar: BarData | null) => void;
  line: boolean;
  height?: number;
  trades?: any[];
  pending?: any[];
  overlays?: { name: string; values: number[]; color: string; pane: number }[];
}) {
  const div = useRef<HTMLDivElement>(null),
    range = useRef<LogicalRange | null>(null),
    refresh = useRef<
      ((bars: BarData[], lines: typeof overlays) => void) | null
    >(null);
  const hasBars = candles.length > 0;
  const structure = JSON.stringify([
    trades,
    pending,
    overlays.map(({ name, color, pane }) => [name, color, pane]),
  ]);
  useLayoutEffect(() => {
    if (!div.current || !hasBars) return;
    const el = div.current;
    const token = (name: string) =>
      getComputedStyle(el)
        .getPropertyValue("--" + name)
        .trim();
    const up = token("up"),
      down = token("down");
    const grid = () => ({
      vertLines: { color: token("line") + "70" },
      horzLines: { color: token("line") + "90" },
    });
    const chart = createChart(el, {
      height: el.clientHeight,
      width: el.clientWidth,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: token("muted"),
        fontSize: 11,
        attributionLogo: true,
      },
      grid: grid(),
      crosshair: {
        vertLine: { color: token("low"), labelBackgroundColor: "#34475f" },
        horzLine: { color: token("low"), labelBackgroundColor: "#34475f" },
      },
      rightPriceScale: {
        borderVisible: false,
        scaleMargins: { top: 0.08, bottom: 0.23 },
      },
      timeScale: {
        timeVisible: true,
        fixLeftEdge: true,
        secondsVisible: false,
        tickMarkMaxCharacterLength: 6,
        borderVisible: false,
        rightOffset: 3,
        minBarSpacing: 0.3,
      },
      handleScroll: { vertTouchDrag: false },
    });
    const series = line
      ? chart.addSeries(LineSeries, { color: up, lineWidth: 2 })
      : chart.addSeries(CandlestickSeries, {
          upColor: up,
          downColor: down,
          borderVisible: false,
          wickUpColor: up,
          wickDownColor: down,
        });
    const volume = chart.addSeries(HistogramSeries, {
      priceScaleId: "vol",
      priceLineVisible: false,
      lastValueVisible: false,
    });
    volume
      .priceScale()
      .applyOptions({ scaleMargins: { top: 0.83, bottom: 0 } });
    for (const o of pending)
      series.createPriceLine({
        price: o.price / 100,
        title: o.type,
        color: "#eab04b",
        lineWidth: 1,
        lineStyle: 2,
      });
    const markers = createSeriesMarkers(series, []);
    const lines = overlays.map((l) =>
      chart.addSeries(
        LineSeries,
        {
          color: l.color,
          title: l.name,
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false,
        },
        l.pane,
      ),
    );
    const scale = chart.timeScale();
    let previous: BarData[] = [];
    let values = new Map<number, BarData>();
    let initial = true;
    if (onInspect)
      chart.subscribeCrosshairMove(({ time }) => {
        onInspect(typeof time === "number" ? (values.get(time) ?? null) : null);
      });

    // Live ticks update the mounted series. Keep the user's zoom and scroll position.
    refresh.current = (bars, studies) => {
      if (previous !== bars) {
        const prevRange = scale.getVisibleLogicalRange(),
          gain = token("up"),
          loss = token("down");
        const following = prevRange && prevRange.to >= previous.length - 1;
        values = new Map(bars.map((b) => [stamp(b.time), b]));
        series.setData(
          bars.map((c) => ({
            time: stamp(c.time),
            open: c.open / 100,
            close: c.close / 100,
            high: c.high / 100,
            low: c.low / 100,
            value: c.close / 100,
          })),
        );
        volume.setData(
          bars.map((c) => ({
            time: stamp(c.time),
            value: c.volume,
            color: (c.close >= c.open ? gain : loss) + "64",
          })),
        );
        markers.setMarkers(
          trades
            .slice()
            .reverse()
            .filter((t) => stamp(t.time) >= stamp(bars[0].time))
            .map((t) => ({
              time: stamp(t.time),
              text: t.side,
              position: t.side === "BUY" ? "belowBar" : "aboveBar",
              shape: t.side === "BUY" ? "arrowUp" : "arrowDown",
              color: t.side === "BUY" ? up : down,
            })),
        );
        if (prevRange && previous.length) {
          const shift = following ? bars.length - previous.length : 0;
          scale.setVisibleLogicalRange({
            from: prevRange.from + shift,
            to: prevRange.to + shift,
          });
        }
        previous = bars;
      }
      lines.forEach((s, i) => {
        const data = studies[i].values;
        s.setData(
          bars.flatMap((b, j) =>
            Number.isFinite(data[j])
              ? [{ time: stamp(b.time), value: data[j] }]
              : [],
          ),
        );
      });
      if (initial) {
        if (range.current) scale.setVisibleLogicalRange(range.current);
        else scale.fitContent();
        initial = false;
      }
    };
    const resize = new ResizeObserver(() => {
      if (el.clientWidth && el.clientHeight)
        chart.resize(el.clientWidth, el.clientHeight);
    });
    resize.observe(el);
    const theme = new MutationObserver(() => {
      chart.applyOptions({
        grid: grid(),
        layout: { textColor: token("muted") },
      });
      if (line) series.applyOptions({ color: token("up") });
      else
        series.applyOptions({
          upColor: token("up"),
          downColor: token("down"),
          wickUpColor: token("up"),
          wickDownColor: token("down"),
        });
    });
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => {
      range.current = scale.getVisibleLogicalRange();
      refresh.current = null;
      onInspect?.(null);
      theme.disconnect();
      resize.disconnect();
      chart.remove();
    };
  }, [hasBars, line, structure, onInspect]);
  useLayoutEffect(() => {
    refresh.current?.(candles, overlays);
  }, [candles, overlays, line, structure, onInspect]);
  return candles.length ? (
    <div className="chart-canvas min-w-0" style={{ height }} ref={div} />
  ) : (
    <p className="empty">Waiting for the first candle</p>
  );
}
