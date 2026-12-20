import { Pause, Play, StepForward } from "lucide-react";
import { useState } from "react";
import { RetryPanel, Button, Field, Modal, Table } from "../components/ui";
import { PriceChart } from "../components/Charts";
import { Plot } from "../components/Plot";
import { useDesk, chooseRun, selection, useTrade } from "../stores/desk";
import { action, useData, exportCSV } from "../services/api";
import { money, percent, ist } from "../../../../packages/shared";
import { riskInputs, size } from "../../../../packages/engine/risk";
import { Metrics } from "./Portfolio";
export function Stock({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const { stocks } = useDesk();
  return (
    <Field label="Stock">
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {stocks.map((s: any) => (
          <option key={s.symbol} value={s.symbol}>
            {s.symbol} · {s.name}
          </option>
        ))}
      </select>
    </Field>
  );
}
function Numbers({
  data,
  set,
  labels,
}: {
  data: any;
  set: (v: any) => void;
  labels: Record<string, string>;
}) {
  return (
    <div className="inputs">
      {Object.entries(labels).map(([k, n]) => (
        <Field key={k} label={n}>
          <input
            type="number"
            min={0}
            step="any"
            value={data[k] ?? ""}
            onChange={(e) =>
              set({
                ...data,
                [k]: e.target.value === "" ? undefined : +e.target.value,
              })
            }
          />
        </Field>
      ))}
    </div>
  );
}
function Risk() {
  const { available } = useDesk();
  const [v, set] = useState({
    capital: available / 100,
    risk: 1,
    entry: 100,
    stop: 96,
    target: 110,
    charges: 50,
  });
  const a = riskInputs.safeParse(v),
    r = a.success ? size(a.data) : null;
  return (
    <>
      <section className="panel">
        <Numbers
          data={v}
          set={set}
          labels={{
            capital: "Capital (₹)",
            risk: "Risk %",
            entry: "Entry (₹)",
            stop: "Stop-loss (₹)",
            target: "Target (₹)",
            charges: "Estimated fees (₹)",
          }}
        />
      </section>
      {r ? (
        <>
          <Metrics
            items={{
              Quantity: r.qty,
              "Capital required": money(r.required * 100),
              "Risk budget": money(r.budget * 100),
              "Potential profit": money(r.profit * 100),
              "Potential loss": money(r.loss * 100),
              "Risk / reward": "1 : " + r.ratio.toFixed(2),
              Charges: money(v.charges * 100),
            }}
          />
          <section className="panel stack">
            <div className="flex overflow-hidden rounded-lg">
              <div style={{ flex: 1, background: "var(--down)", height: 22 }} />
              <div style={{ flex: r.ratio, background: "var(--up)" }} />
            </div>
            <div className="row between">
              <span>Stop ₹{v.stop}</span>
              <span>Entry ₹{v.entry}</span>
              <span>Target ₹{v.target}</span>
            </div>
          </section>
        </>
      ) : (
        <p className="down">{a.error?.issues[0].message}</p>
      )}
      <p className="muted">
        Planning illustration for a long position. Gaps and charges can increase
        simulated losses. Gross outcomes exclude costs.
      </p>
    </>
  );
}
export function Performance({ r }: { r: any }) {
  return (
    <>
      <Metrics
        items={{
          "Closed trades": r.closed,
          Wins: r.wins,
          Losses: r.losses,
          "Win rate": percent(r.winRate),
          "Max drawdown": percent(-r.maxDrawdown),
          "Profit factor": r.factor?.toFixed(2) ?? "—",
          "Avg profit": money(r.avgWin),
          "Avg loss": money(r.avgLoss),
          "Best exit": r.closed ? money(r.best) : "—",
          "Worst exit": r.closed ? money(r.worst) : "—",
          Expectancy: money(r.expectancy),
          "Reward / risk": r.reward?.toFixed(2) ?? "—",
          "Win streak": r.winningStreak,
          "Loss streak": r.losingStreak,
        }}
      />
      <div className="equal">
        {["Equity", "Drawdown"].map((t, i) => (
          <section className="panel stack" key={t}>
            <h3>
              {t} {i ? "(₹ from peak)" : ""}
            </h3>
            <Plot
              color={i ? "var(--down)" : "var(--mint)"}
              data={r.curve.map((p: any) => ({
                name: ist(p.time, true),
                value: i
                  ? -(
                      p.decline ??
                      (p.equity * p.drawdown) / (100 - p.drawdown || 1)
                    )
                  : p.equity,
              }))}
            />
          </section>
        ))}
      </div>
    </>
  );
}
function Backtests() {
  const datasets = useData("/datasets"),
    history = datasets.data?.filter((d: any) => d.kind === "HISTORY"),
    saved = useData("/backtests"),
    presets = useData("/strategies");
  const [label, rename] = useState(""),
    [preset, pickPreset] = useState("");
  const chosen = presets.data?.find((p: any) => p.id === preset);
  const [v, set] = useState<any>({
    symbol: "NILA",
    name: "SMA",
    capital: 1000000,
    fast: 9,
    slow: 21,
    qty: 10,
    stop: 2,
    target: 4,
    brokerage: 5,
    slippage: 2,
  });
  const [result, show] = useState<any>(),
    r = result?.result;
  const queries = [datasets, presets, saved];
  if (queries.some((q) => q.isError))
    return <RetryPanel label="Strategy research" queries={queries} />;
  const config = {
    ...v,
    capital: Math.round(v.capital * 100),
    datasetId: v.datasetId || history?.[0]?.id,
  };
  function load(p: any) {
    pickPreset(p?.id || "");
    rename(p?.name || "");
    if (p) {
      set({ ...p.config, capital: p.config.capital / 100 });
      show(undefined);
    }
  }
  async function save(update: boolean) {
    const result = await action(
      "/strategies" + (update ? "/" + preset : ""),
      { name: label, config },
      "Strategy saved",
      update ? "PATCH" : "POST",
    );
    if (result?.id) pickPreset(result.id);
  }
  async function run() {
    const t = await action("/backtests", config, "Backtest saved");
    if (t) show(t);
  }
  return (
    <>
      <section className="panel stack">
        <h3>Synthetic experiment</h3>
        <div className="inputs">
          <Field label="Saved strategy">
            <select
              value={preset}
              onChange={(e) =>
                load(presets.data?.find((p: any) => p.id === e.target.value))
              }
            >
              <option value="">New configuration</option>
              {presets.data?.map((p: any) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Strategy name">
            <input
              value={label}
              maxLength={48}
              placeholder="Name this configuration"
              onChange={(e) => rename(e.target.value)}
            />
          </Field>
        </div>
        <div className="inputs">
          <Stock
            value={v.symbol}
            onChange={(symbol) => set({ ...v, symbol })}
          />
          <Field label="Completed dataset">
            <select
              value={v.datasetId || ""}
              onChange={(e) => set({ ...v, datasetId: e.target.value })}
            >
              {history?.map((d: any) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Strategy">
            <select
              value={v.name}
              onChange={(e) => set({ ...v, name: e.target.value })}
            >
              {["SMA", "EMA", "RSI", "MACD", "Bollinger"].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </Field>
        </div>
        <Numbers
          data={v}
          set={set}
          labels={{
            capital: "Capital (₹)",
            fast: "Fast period",
            slow: "Slow period",
            qty: "Position size",
            stop: "Stop %",
            target: "Target %",
            brokerage: "Brokerage (bps)",
            slippage: "Slippage (bps)",
          }}
        />
        <small>
          Signals execute at the next opening. One basis point is 0.01%. Each
          run keeps a snapshot of its settings. Saved strategies can be reused
          independently.
        </small>
        <div className="row">
          <Button
            disabled={!config.datasetId || label.trim().length < 2}
            onClick={() => save(false)}
          >
            Save strategy
          </Button>
          {chosen && (
            <>
              <Button onClick={() => save(true)}>Update strategy</Button>
              <Button
                onClick={async () => {
                  if (
                    confirm(
                      "Delete this saved configuration? Backtest results will remain.",
                    ) &&
                    (await action(
                      "/strategies/" + preset,
                      {},
                      "Strategy deleted",
                      "DELETE",
                    ))
                  )
                    load(null);
                }}
              >
                Delete strategy
              </Button>
            </>
          )}
        </div>
        <Button className="primary" disabled={!history?.length} onClick={run}>
          Run backtest
        </Button>
      </section>
      {r && (
        <>
          <Metrics
            items={{
              "Initial capital": money(r.initial),
              "Final capital": money(r.final),
              "Total return": percent(r.returnPct),
              "Buy & hold": percent(r.benchmark),
              Fills: r.trades.length,
              "Total charges": money(r.charges),
            }}
          />
          <Performance r={r} />
          <section className="panel stack">
            <h3>Backtest trades</h3>
            <Table
              head={[
                "Time",
                "Side",
                "Quantity",
                "Price",
                "Charges",
                "Realised",
              ]}
              rows={r.trades.map((t: any) => [
                ist(t.time),
                t.side,
                t.qty,
                money(t.price),
                money(t.fee),
                money(t.profit),
              ])}
            />
            <Button
              onClick={() =>
                exportCSV("backtest", [
                  ["Strategy", "Return %", "Max drawdown %"],
                  [result.config.name, r.returnPct, r.maxDrawdown],
                  ["Time", "Side", "Paise", "Qty", "Fee", "Profit"],
                  ...r.trades.map((t: any) => [
                    t.time,
                    t.side,
                    t.price,
                    t.qty,
                    t.fee,
                    t.profit,
                  ]),
                ])
              }
            >
              Export results
            </Button>
          </section>
        </>
      )}
      <section className="panel stack">
        <h3>Compare backtests</h3>
        <Table
          head={[
            "Strategy",
            "Symbol",
            "Dataset",
            "Periods",
            "Win rate",
            "Charges",
            "Buy & hold",
            "Return",
            "Drawdown",
            "Action",
          ]}
          rows={
            saved.data?.map((s: any) => [
              s.config.name,
              s.config.symbol,
              history?.find((d: any) => d.id === s.config.datasetId)?.name,
              s.config.fast + " / " + s.config.slow,
              percent(s.winRate),
              money(s.charges),
              percent(s.benchmark),
              percent(s.returnPct),
              percent(-s.maxDrawdown),
              <button
                onClick={async () => {
                  const b = await action(
                    "/backtests/" + s.id,
                    undefined,
                    "",
                    "GET",
                  );
                  if (b) {
                    load(null);
                    show(b);
                    set({ ...b.config, capital: b.config.capital / 100 });
                  }
                }}
              >
                Load
              </button>,
            ]) || []
          }
        />
      </section>
    </>
  );
}
export function SessionControls() {
  const { base, run } = useDesk();
  if (run.challengeId)
    return <small>Competition clock · server controlled</small>;
  const control = (actionName: string, speed?: number) =>
    action(base + "/control", { action: actionName, speed }, "");
  return (
    <div className="row playback">
      {run.minute < 375 ? (
        <>
          <Button onClick={() => control(run.playing ? "pause" : "play")}>
            {run.playing ? <Pause size={14} /> : <Play size={14} />}
            {run.playing ? "Pause" : "Play"}
          </Button>
          <Button onClick={() => control("step")}>
            <StepForward size={14} />
            Next candle
          </Button>
          <select
            aria-label="Playback speed"
            value={run.speed}
            onChange={(e) => control("speed", +e.target.value)}
          >
            {[1, 5, 15].map((s) => (
              <option key={s} value={s}>
                {s}×
              </option>
            ))}
          </select>
        </>
      ) : !run.datasetId ? (
        <Button onClick={() => control("nextDay")}>Start next day</Button>
      ) : (
        <strong>Session complete</strong>
      )}
    </div>
  );
}
function Replay() {
  const d = useDesk(),
    { run, runs } = d;
  const datasets = useData("/datasets"),
    data = datasets.data?.filter((d: any) => d.kind === "REPLAY"),
    scenarios = useData("/scenarios");
  const [scenario, set] = useState(""),
    [recording, record] = useState(run.datasetId || ""),
    [stock, pick] = useState(selection.getState().symbol),
    [confirm, open] = useState(false),
    trade = useTrade();
  const scenarioId = scenario || run.scenarioId,
    sessions = data?.filter((x: any) => x.scenarioId === scenarioId) ?? [],
    dataset = sessions.find((s: any) => s.id === recording) ?? sessions[0];
  const bars = useData(d.base + "/candles?symbol=" + stock, !!run.datasetId);
  const queries = [datasets, scenarios, ...(run.datasetId ? [bars] : [])];
  if (queries.some((q) => q.isError))
    return <RetryPanel label="Replay" queries={queries} />;
  async function start(replay: boolean, restart = false, pre = false) {
    const t = await action(
      "/runs",
      {
        scenarioId: restart ? run.scenarioId : scenarioId,
        datasetId: replay ? (restart ? run.datasetId : dataset?.id) : undefined,
        pre,
      },
      "Session started",
    );
    if (t) {
      selection.setState({ symbol: stock });
      chooseRun(t.id);
      open(false);
    }
  }
  return (
    <>
      <section className="panel stack">
        <h3>
          {run.name} · {ist(d.time)} IST
        </h3>
        <SessionControls />
        <progress
          className="w-full"
          max={375}
          value={Math.max(0, run.minute)}
        />
        <div className="inputs">
          <Stock value={stock} onChange={pick} />
          <Field label="Scenario">
            <select value={scenarioId} onChange={(e) => set(e.target.value)}>
              {scenarios.data?.map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Available session">
            <select
              value={dataset?.id || ""}
              onChange={(e) => record(e.target.value)}
              disabled={!dataset}
            >
              {!dataset && <option value="">No recording</option>}
              {sessions.map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="row">
          <Button
            className="primary"
            onClick={() => start(true)}
            disabled={!dataset}
          >
            Start replay
          </Button>
          <Button onClick={() => trade(stock)}>Open terminal</Button>
          {run.datasetId && (
            <Button onClick={() => start(true, true)}>Restart replay</Button>
          )}
          <Button onClick={() => open(true)}>Reset practice account</Button>
          <Button onClick={() => start(false, false, true)}>
            Start pre-market
          </Button>
        </div>
        <small>
          Separate wallet per attempt. Practice time runs at one simulated
          minute every five seconds at 1×. Simulated pre-market opens at 09:00,
          trading at 09:15, square-off at 15:20 and close at 15:30 IST.
        </small>
      </section>
      {run.datasetId && (
        <section className="panel stack">
          <div className="row between">
            <h3>
              {stock} · {data?.find((s: any) => s.id === run.datasetId)?.name}
            </h3>
            <Button onClick={() => trade(stock)}>Trade {stock}</Button>
          </div>
          {bars.data?.length ? (
            <PriceChart
              key={stock}
              candles={bars.data}
              line={false}
              height={260}
              trades={d.trades.filter((t: any) => t.symbol === stock)}
              pending={d.orders.filter(
                (o: any) => o.symbol === stock && o.status === "OPEN",
              )}
            />
          ) : (
            <p>Waiting for the first candle</p>
          )}
          <small>
            <a href="https://www.tradingview.com/">
              Lightweight Charts™ © 2026 TradingView, Inc.
            </a>
          </small>
        </section>
      )}
      {confirm && (
        <Modal title="Reset practice account?" close={() => open(false)}>
          Start a fresh wallet with ₹10 lakh. Previous sessions remain
          available.<Button onClick={() => start(false)}>Confirm reset</Button>
        </Modal>
      )}
      <h3>
        {run.minute === 375 ? "End-of-session report" : "Session performance"}
      </h3>
      <Metrics
        items={{
          Equity: money(d.equity),
          Realised: money(d.wallet.realised),
          Charges: money(d.wallet.charges),
          Fills: d.trades.length,
        }}
      />
      <section className="panel stack">
        <h3>Compare attempts</h3>
        <Table
          head={["Session", "Recording", "Equity", "Status", "Action"]}
          rows={runs.map((r: any, i: number) => [
            i + 1 + ". " + r.name,
            data?.find((s: any) => s.id === r.datasetId)?.name ||
              "Live simulation",
            r.id === run.id
              ? money(d.equity)
              : r.wallet != null
                ? money(r.wallet)
                : "—",
            (r.id === run.id ? run.minute : r.minute) === 375
              ? "Closed"
              : "In progress",
            <button onClick={() => chooseRun(r.id)}>Review</button>,
          ])}
        />
      </section>
    </>
  );
}
export function Research({ page }: { page: string }) {
  return page === "Risk Calculator" ? (
    <Risk />
  ) : page === "Market Replay" ? (
    <Replay />
  ) : (
    <Backtests />
  );
}
