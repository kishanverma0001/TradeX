import { useId } from "react";
import {
  AreaChart,
  Area,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  XAxis,
  YAxis,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  ReferenceDot,
  ReferenceLine,
} from "recharts";
import { money, percent } from "../../../../packages/shared";
import { Empty } from "./ui";

const palette = [
  "var(--mint)",
  "var(--blue)",
  "var(--gold)",
  "var(--down)",
  "#a68af4",
  "#4dbacc",
  "#e799ba",
];
export function Plot({
  data,
  type = "area",
  counts = false,
  benchmark = false,
  color = "var(--mint)",
}: {
  data: { name: string; value: number }[];
  type?: string;
  counts?: boolean;
  benchmark?: boolean;
  color?: string;
}) {
  const id = useId().replaceAll(":", "");
  const isPie = type === "pie",
    bar = type === "bar";
  if (!data.length || (isPie && !data.some((d) => d.value > 0)))
    return (
      <Empty
        kind="chart"
        title={isPie ? "No allocation yet" : "No performance data yet"}
        hint={
          isPie
            ? "The breakdown will appear once there’s value to display."
            : "Results will appear as you trade."
        }
      />
    );
  const format = (v: number) =>
    benchmark
      ? percent(v)
      : counts
        ? v.toLocaleString("en-IN") + (v === 1 ? " entry" : " entries")
        : money(v);
  const tip = (
    <Tooltip
      cursor={
        bar
          ? { fill: "var(--card)" }
          : { stroke: "var(--low)", strokeDasharray: "4 4" }
      }
      isAnimationActive={false}
      content={({ active, payload }) => {
        if (!active || !payload?.length) return null;
        const p = payload[0];
        return (
          <div className="chart-tip">
            <small>
              {benchmark ? "SIM 50 · " : ""}
              {p.payload.name}
            </small>
            <b className="mono">{format(Number(p.value))}</b>
          </div>
        );
      }}
    />
  );
  if (isPie) {
    const total = data.reduce((sum, d) => sum + d.value, 0);
    const fill = (i: number) =>
      data[i].name === "Loss" ? "var(--down)" : palette[i % palette.length];
    return (
      <div className="donut">
        <div>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                dataKey="value"
                nameKey="name"
                innerRadius="68%"
                outerRadius="94%"
                paddingAngle={data.length > 1 ? 1 : 0}
                stroke="var(--panel)"
                isAnimationActive={false}
              >
                {data.map((_, i) => (
                  <Cell key={i} fill={fill(i)} />
                ))}
              </Pie>
              {tip}
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="legend">
          {data.map((d, i) => (
            <div key={d.name} title={format(d.value)}>
              <i style={{ background: fill(i) }} />
              <span>{d.name}</span>
              <strong className="mono">
                {((100 * d.value) / total).toFixed(1)}%
              </strong>
            </div>
          ))}
        </div>
      </div>
    );
  }
  const last = data.at(-1)!;
  const ticks = { fontSize: 11, fill: "var(--low)" };
  const axis = (
    <>
      <CartesianGrid
        vertical={false}
        stroke="var(--line)"
        strokeDasharray="3 4"
      />
      <XAxis
        dataKey="name"
        tick={ticks}
        axisLine={false}
        tickLine={false}
        tickMargin={10}
        minTickGap={42}
        interval="preserveStartEnd"
      />
      <YAxis
        tick={ticks}
        axisLine={false}
        tickLine={false}
        width={benchmark ? 59 : 83}
        tickMargin={8}
        allowDecimals={!counts}
        tickCount={5}
        domain={
          benchmark
            ? [(min: number) => min - 0.02, (max: number) => max + 0.02]
            : bar
              ? [(n: number) => Math.min(0, n), (n: number) => Math.max(0, n)]
              : [(min: number) => min - 100, (max: number) => max + 100]
        }
        tickFormatter={(v) =>
          benchmark
            ? v.toFixed(2) + "%"
            : (counts ? v : v / 100).toLocaleString("en-IN", {
                maximumFractionDigits: 2,
              })
        }
      />
    </>
  );
  return (
    <div className="plot">
      <ResponsiveContainer width="100%" height="100%">
        {bar ? (
          <BarChart data={data} margin={{ top: 10, right: 12 }}>
            {axis}
            {tip}
            <Bar
              dataKey="value"
              maxBarSize={42}
              isAnimationActive={false}
              radius={[4, 4, 0, 0]}
            >
              {data.map((d, i) => (
                <Cell
                  key={i}
                  fill={
                    counts ? "var(--blue)" : d.value < 0 ? "var(--down)" : color
                  }
                />
              ))}
            </Bar>
          </BarChart>
        ) : (
          <AreaChart data={data} margin={{ top: 10, right: 14 }}>
            <defs>
              <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity=".22" />
                <stop offset="100%" stopColor={color} stopOpacity=".01" />
              </linearGradient>
            </defs>
            {axis}
            {tip}
            <Area
              dataKey="value"
              stroke={color}
              strokeWidth={2}
              fill={"url(#" + id + ")"}
              fillOpacity={1}
              isAnimationActive={false}
              activeDot={{ r: 4, stroke: "var(--panel)", strokeWidth: 2 }}
            />
            {benchmark && (
              <ReferenceLine
                y={0}
                stroke="var(--mint)"
                strokeWidth={1.5}
                strokeDasharray="5 3"
              />
            )}
            <ReferenceDot
              x={last.name}
              y={last.value}
              r={4}
              fill={color}
              stroke="var(--panel)"
              strokeWidth={2}
            />
          </AreaChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
