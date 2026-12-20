import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Wallet,
  ChartNoAxesCombined,
  Layers3,
  Banknote,
  ArrowUpRight,
  ArrowDownRight,
  ArrowRight,
  Bell,
  Download,
} from "lucide-react";
import {
  RetryPanel,
  Skeleton,
  Button,
  Table,
  Tabs,
  Instrument,
  Empty,
} from "../components/ui";
import { useDesk, useTrade } from "../stores/desk";
import { action, exportCSV, useData } from "../services/api";
import { Watch, Movement } from "./Trading";
import { Spark } from "../components/Charts";
import { Plot } from "../components/Plot";
import {
  money,
  percent,
  ist,
  chartTime,
  capital,
} from "../../../../packages/shared";
const definitions: Record<string, string> = {
  "Closed trades": "Number of sell fills",
  Wins: "Sales with positive realised P&L",
  Losses: "Sales with negative realised P&L",
  "Win rate": "Winning exits divided by all exits",
  "Max drawdown": "Largest percentage decline from a prior equity peak",
  "Profit factor": "Total wins divided by absolute losses",
  "Avg profit": "Mean positive realised result",
  "Avg loss": "Mean negative realised result",
  "Best exit": "Largest realised gain",
  "Worst exit": "Largest realised loss",
  Expectancy: "Average realised P&L per exit",
  "Reward / risk": "Average win divided by absolute average loss",
  "Win streak": "Longest run of profitable exits",
  "Loss streak": "Longest run of losing exits",
  "All fills": "Number of buys and sells",
  Charges: "Total simulated fees paid",
  "Best stock": "Highest combined realised result",
  "Worst stock": "Lowest combined realised result",
  "Best strategy": "Best realised result by journal tag",
  "Best hour (IST)": "Simulated hour with the largest realised result",
};
export function Metrics({ items }: { items: Record<string, string | number> }) {
  return (
    <div className="metrics">
      {Object.entries(items).map(([k, v]) => (
        <div className="panel" key={k} title={definitions[k] || k}>
          <small>{k}</small>
          <strong
            className={
              (String(v).includes("₹") ? "mono " : "") +
              (String(v).startsWith("-") ? "down" : "")
            }
          >
            {v}
          </strong>
        </div>
      ))}
    </div>
  );
}
export function Records({
  page,
  short = false,
}: {
  page: string;
  short?: boolean;
}) {
  const d = useDesk(),
    { holdings, base } = d,
    trade = useTrade();
  const resource =
    page === "Orders"
      ? "orders"
      : page === "Trade History"
        ? "trades"
        : ["Funds", "Cash ledger"].includes(page)
          ? "transactions"
          : "";
  const [offset, move] = useState(0);
  const paged = useData(
    base + "/" + resource + "?limit=50&offset=" + offset,
    !!resource && !short,
  );
  const rowsPage = short
    ? null
    : paged.data?.map((v: any) => ({ ...v, symbol: v.stock?.symbol }));
  const orders = resource === "orders" && rowsPage ? rowsPage : d.orders,
    trades = resource === "trades" && rowsPage ? rowsPage : d.trades,
    ledger = resource === "transactions" && rowsPage ? rowsPage : d.ledger;
  const controls =
    !short && resource && (offset > 0 || rowsPage?.length === 50) ? (
      <div className="row">
        <Button disabled={!offset} onClick={() => move(offset - 50)}>
          Previous
        </Button>
        <Button
          disabled={rowsPage?.length !== 50}
          onClick={() => move(offset + 50)}
        >
          Next
        </Button>
      </div>
    ) : null;
  const [q, set] = useState(""),
    [sector, filter] = useState(""),
    [sort, order] = useState("symbol");
  if (resource && !short) {
    if (paged.isError) return <RetryPanel label={page} queries={[paged]} />;
    if (!rowsPage) return <Skeleton />;
  }
  const cap = short ? 5 : undefined;
  if (["Funds", "Cash ledger"].includes(page))
    return (
      <>
        {controls}
        <Table
          head={[
            "ID",
            "Order",
            "Type",
            "Credit",
            "Debit",
            "Balance",
            "Time (IST)",
            "Description",
          ]}
          rows={ledger
            .slice(0, cap)
            .map((l: any) => [
              <abbr title={l.id}>{l.id.slice(0, 8)}</abbr>,
              l.orderId ? (
                <span title={l.orderId}>{l.orderId.slice(0, 8)}</span>
              ) : (
                "—"
              ),
              l.kind,
              money(Math.max(l.amount, 0)),
              money(Math.max(-l.amount, 0)),
              money(l.balance),
              ist(l.createdAt, true),
              l.description,
            ])}
        />
      </>
    );
  if (page === "Trade History")
    return (
      <>
        {controls}
        <Table
          head={[
            "Symbol",
            "Side",
            "Quantity",
            "Fill",
            "Fees",
            "Realised",
            "IST",
            "Trade ID",
          ]}
          rows={trades
            .slice(0, cap)
            .map((t: any) => [
              t.symbol,
              t.side,
              t.qty,
              money(t.price),
              money(t.fee),
              money(t.profit),
              ist(t.time, true),
              t.id,
            ])}
        />
      </>
    );
  if (page.toLowerCase().includes("orders"))
    return (
      <>
        {controls}
        <Table
          head={["Symbol", "Side", "Type", "Qty", "Price", "Status", "Action"]}
          rows={orders
            .filter(
              (o: any) =>
                page === "Orders" ||
                o.status === (page === "Open orders" ? "OPEN" : "FILLED"),
            )
            .slice(0, cap)
            .map((o: any) => [
              o.symbol,
              o.side,
              o.type,
              o.qty,
              o.price ? money(o.price) : "Market",
              o.status,
              o.status === "OPEN" ? (
                <button
                  className="down"
                  onClick={() =>
                    action(
                      base + "/orders/" + o.id + "/cancel",
                      {},
                      "Cancelled",
                    )
                  }
                >
                  Cancel
                </button>
              ) : (
                o.reason || "—"
              ),
            ])}
        />
      </>
    );
  const rows = holdings
    .filter(
      (h: any) =>
        (page === "Portfolio" ||
          h.product === (page === "Positions" ? "INTRADAY" : "DELIVERY")) &&
        (!sector || h.sector === sector) &&
        (h.symbol + h.name).toLowerCase().includes(q.toLowerCase()),
    )
    .sort((a: any, b: any) =>
      sort === "symbol" ? a.symbol.localeCompare(b.symbol) : b[sort] - a[sort],
    )
    .slice(0, cap);
  const head = [
    "Symbol",
    "Name",
    "Product",
    "Quantity",
    "Free shares",
    "Avg",
    "LTP",
    "Cost",
    "Value",
    "P&L",
    "Return",
  ];
  const values = rows.map((h: any) => [
    h.symbol,
    h.name,
    h.product,
    h.qty,
    h.qty - h.reserved,
    money(h.cost / h.qty),
    money(h.close),
    money(h.cost),
    money(h.value),
    money(h.value - h.cost),
    percent(100 * (h.value / h.cost - 1)),
  ]);
  return (
    <>
      {!short && (
        <div className="row">
          <input
            className="control"
            placeholder="Search holdings"
            value={q}
            onChange={(e) => set(e.target.value)}
          />
          <select
            aria-label="Filter sector"
            value={sector}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All sectors</option>
            {Array.from(
              new Set<string>(holdings.map((h: any) => h.sector)),
            ).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
          <select
            aria-label="Sort"
            value={sort}
            onChange={(e) => order(e.target.value)}
          >
            {["symbol", "qty", "value", "cost"].map((n) => (
              <option value={n} key={n}>
                {n === "qty" ? "Quantity" : n[0].toUpperCase() + n.slice(1)}
              </option>
            ))}
          </select>
          <Button onClick={() => exportCSV(page, [head, ...values])}>
            <Download size={14} />
            Export CSV
          </Button>
        </div>
      )}
      <Table
        head={[...head, "Actions"]}
        rows={rows.map((h: any, i: number) => [
          <button className="row ticker" onClick={() => trade(h.symbol)}>
            <Instrument symbol={h.symbol} />
            {h.symbol}
          </button>,
          ...values[i].slice(1),
          <div className="row">
            {["BUY", "SELL"].map((side) => (
              <button
                key={side}
                className={side === "BUY" ? "up" : "down"}
                onClick={() => trade(h.symbol, side, h.product)}
              >
                {side}
              </button>
            ))}
          </div>,
        ])}
      />
    </>
  );
}
export function Portfolio({ page }: { page: string }) {
  const d = useDesk(),
    {
      wallet,
      equity,
      invested,
      marketValue,
      available,
      today,
      holdings,
      stocks,
      indices,
      sectors,
      notices,
    } = d;
  const daily = useData(d.base + "/analytics/pnl", page === "Dashboard");
  const [period, set] = useState(0),
    [compare, setCompare] = useState(true),
    [view, change] = useState("Gainers"),
    [activity, setActivity] = useState("Positions"),
    trade = useTrade();
  const metrics = {
    "Account equity": money(equity),
    "Available balance": money(available),
    Invested: money(invested),
    Reserved: money(wallet.reserved),
    "Today’s P&L": money(today),
    "Overall P&L": money(equity - capital),
    "Portfolio return": percent(100 * (equity / capital - 1)),
  };
  if (page === "Funds")
    return (
      <>
        <Metrics
          items={{
            ...metrics,
            "Starting capital": money(capital),
            "Market value": money(marketValue),
            Realised: money(wallet.realised),
            Unrealised: money(marketValue - invested),
            "Total charges": money(wallet.charges),
          }}
        />
        <section className="panel">
          <Records page={page} />
        </section>
      </>
    );
  if (!["Portfolio", "Dashboard"].includes(page))
    return (
      <section className="panel stack">
        <Records page={page} />
      </section>
    );
  const dashboard = page === "Dashboard",
    history = d.history,
    days = [1, 7, 30, 90, 180, 365, Infinity],
    active = stocks.filter((s: any) => s.active),
    movers = active.filter((s: any) =>
      view === "Gainers" ? s.pct > 0 : view === "Losers" ? s.pct < 0 : true,
    ),
    down = active.filter((s: any) => s.pct < 0).length,
    up = active.filter((s: any) => s.pct > 0).length;
  const summary = [
    {
      label: "Account equity",
      amount: equity,
      Icon: Wallet,
      note: "Portfolio return",
      detail: metrics["Portfolio return"],
      direction: equity - capital,
    },
    {
      label: "Today’s P&L",
      amount: today,
      Icon: ChartNoAxesCombined,
      note: "Overall P&L",
      detail: metrics["Overall P&L"],
      direction: equity - capital,
    },
    {
      label: "Invested",
      amount: invested,
      Icon: Layers3,
      note: "Market value",
      detail: money(marketValue),
    },
    {
      label: "Available balance",
      amount: available,
      Icon: Banknote,
      note: "Reserved",
      detail: money(wallet.reserved),
    },
  ];
  // Until the first trade cash stays flat. Show it alongside the session benchmark.
  const lastMinute = Math.min(374, d.run.minute);
  const stride = Math.max(1, Math.floor((lastMinute + 1) / 52));
  const benchmark = indices[0];
  const cashOnly =
    dashboard &&
    period === 0 &&
    !d.trades.length &&
    equity === capital &&
    benchmark.spark.length > 1;
  const comparison = cashOnly && compare;
  const performance = history
    .filter(
      (h: any) =>
        period === 6 ||
        Date.parse(h.time) >=
          chartTime(d.run.day - days[period] + 1, 0).getTime(),
    )
    .map((h: any) => ({ name: ist(h.time, period > 0), value: h.equity }));
  return (
    <>
      <div className="summary-grid">
        {summary.map(({ label, amount, Icon, note, detail, direction }) => (
          <section key={label} className="panel summary-stat">
            <div className="row between">
              <span>{label}</span>
              <Icon size={16} />
            </div>
            <strong
              className={
                label === "Today’s P&L" && amount !== 0
                  ? amount > 0
                    ? "up"
                    : "down"
                  : ""
              }
            >
              {money(amount)}
            </strong>
            <small>
              {note}{" "}
              <b className={direction ? (direction > 0 ? "up" : "down") : ""}>
                {direction ? (
                  direction > 0 ? (
                    <ArrowUpRight size={13} />
                  ) : (
                    <ArrowDownRight size={13} />
                  )
                ) : null}
                {detail}
              </b>
            </small>
          </section>
        ))}
      </div>
      {!dashboard && (
        <div className="panel holding-summary">
          <strong>{holdings.length} holdings and positions</strong>
          <span>
            Unrealised P&L{" "}
            <b
              className={
                marketValue < invested
                  ? "down"
                  : marketValue > invested
                    ? "up"
                    : ""
              }
            >
              {money(marketValue - invested)}
            </b>
          </span>
        </div>
      )}
      <div className="split account-chart">
        <section className="panel stack equity-plot">
          <div className="row between">
            <h3>Portfolio performance</h3>
            <div className="tabs">
              {["1D", "1W", "1M", "3M", "6M", "1Y", "ALL"].map((n, i) => (
                <button
                  key={n}
                  disabled={i !== 6 && days[i] > d.run.day + 1}
                  aria-pressed={i === period}
                  onClick={() => set(i)}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
          <div className="row between plot-label">
            {comparison ? (
              <>
                <span>Equity 0.00%</span>
                <span className="index-key">
                  SIM 50 {percent(benchmark.pct)}
                </span>
              </>
            ) : (
              <>
                <span className={equity < capital ? "negative-key" : ""}>
                  Equity · INR
                </span>
                <strong className="mono">{money(equity)}</strong>
              </>
            )}
            {cashOnly && (
              <button
                onClick={() => setCompare(!compare)}
                aria-label={
                  comparison
                    ? "Show equity in rupees"
                    : "Compare against SIM 50"
                }
              >
                {comparison ? "₹ INR" : "Compare"}
              </button>
            )}
          </div>
          {comparison ? (
            <Plot
              benchmark
              color="var(--blue)"
              data={benchmark.spark.map((factor: number, index: number) => ({
                name:
                  index === 0
                    ? "Prev"
                    : ist(
                        chartTime(
                          d.run.day,
                          Math.min(lastMinute, (index - 1) * stride),
                        ),
                      ),
                value: (factor - 1) * 100,
              }))}
            />
          ) : (
            <Plot
              data={performance}
              color={equity < capital ? "var(--down)" : "var(--mint)"}
            />
          )}
        </section>
        <Watch short />
      </div>
      <section className="panel overview stack">
        <div className="row between">
          <h3>Market overview</h3>
          <div
            className="breadth"
            title={up > active.length / 2 ? "Bullish" : "Neutral or bearish"}
          >
            <span className="up">{up} advancing</span>
            <div>
              <i style={{ width: (100 * up) / (active.length || 1) + "%" }} />
              <i style={{ width: (100 * down) / (active.length || 1) + "%" }} />
            </div>
            <span className="down">{down} declining</span>
            <span>{active.length - up - down} flat</span>
          </div>
        </div>
        <div className="index-grid">
          {indices.map((s: any) => (
            <div key={s.name}>
              <div>
                <small>{s.name}</small>
                <strong>
                  {s.value.toLocaleString("en-IN", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </strong>
                <Movement n={s.pct} />
              </div>
              <Spark data={s.spark} />
            </div>
          ))}
        </div>
      </section>
      {dashboard && (
        <div className="equal">
          <section className="panel stack movers">
            <div className="row between">
              <h3>Market movers</h3>
              <Tabs
                items={["Gainers", "Losers", "Most active"]}
                value={view}
                onSelect={change}
              />
            </div>
            <div>
              {!movers.length && (
                <p className="empty">No matching stocks yet.</p>
              )}
              {movers
                .sort((a: any, b: any) =>
                  view === "Gainers"
                    ? b.pct - a.pct
                    : view === "Losers"
                      ? a.pct - b.pct
                      : b.volume - a.volume,
                )
                .slice(0, 6)
                .map((s: any) => (
                  <button
                    className="mover-line"
                    key={s.symbol}
                    onClick={() => trade(s.symbol)}
                  >
                    <span className="row">
                      <Instrument symbol={s.symbol} />
                      <strong>{s.symbol}</strong>
                    </span>
                    <Spark data={s.spark} />
                    <span className="mono">{money(s.close)}</span>
                    {view === "Most active" && (
                      <small>{s.volume.toLocaleString("en-IN")} shares</small>
                    )}
                    <Movement n={s.pct} />
                  </button>
                ))}
            </div>
          </section>
          <section className="panel stack sector-panel">
            <div className="row between">
              <h3>Sector performance</h3>
              <Link className="minor-link" to="/app/markets">
                All markets <ArrowRight size={14} />
              </Link>
            </div>
            <div className="heat">
              {sectors.map((s: any) => (
                <div
                  key={s.name}
                  style={
                    {
                      "--intensity":
                        Math.min(25, 7 + Math.abs(s.pct) * 5) + "%",
                    } as React.CSSProperties
                  }
                  className={s.pct >= 0 ? "up" : "down"}
                >
                  <span>{s.name}</span>
                  {percent(s.pct)}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
      {dashboard && (
        <section className="panel stack activity-feed">
          <Tabs
            items={["Positions", "Open orders", "Trade History", "Cash ledger"]}
            value={activity}
            onSelect={setActivity}
          />
          <Records key={activity} page={activity} short />
        </section>
      )}
      <div className="equal allocations">
        {["symbol", "sector"].map((k) => (
          <section className="panel" key={k}>
            <h3>{k === "symbol" ? "Asset" : "Sector"} allocation</h3>
            <Plot
              type="pie"
              data={Object.entries(
                Object.groupBy<string, any>(holdings, (h: any) => h[k]),
              ).map(([name, a]) => ({
                name,
                value: (a as any[]).reduce((v, h) => v + h.value, 0),
              }))}
            />
          </section>
        ))}
      </div>
      {!dashboard &&
        ["Portfolio", "Trade History"].map((n) => (
          <section key={n} className="panel stack">
            <h3>{n === "Portfolio" ? "Holdings and positions" : n}</h3>
            <Records page={n} />
          </section>
        ))}
      {dashboard && (
        <div className="equal">
          <section className="panel stack">
            <h3>Daily realised P&L</h3>
            <Plot type="bar" data={daily.data || []} />
          </section>
          <section className="panel stack">
            <div className="row between">
              <h3>Recent notifications</h3>
              <Link className="minor-link" to="/app/notifications">
                View all <ArrowRight size={14} />
              </Link>
            </div>
            {notices.slice(0, 5).map((n: any) => (
              <div className="row recent" key={n.id}>
                <Bell size={14} />
                {n.message}
              </div>
            ))}
            {!notices.length && (
              <Empty
                title="You’re up to date"
                hint="Fills, alerts and session updates will appear here."
              />
            )}
          </section>
        </div>
      )}
    </>
  );
}
