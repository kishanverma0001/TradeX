import { useRef, useState, useMemo } from "react";
import {
  Plus,
  Minus,
  Maximize2,
  Star,
  X,
  GripVertical,
  Pencil,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Search,
  Check,
  SlidersHorizontal,
  ShieldCheck,
} from "lucide-react";
import { Link } from "react-router-dom";
import {
  Button,
  Modal,
  Tabs,
  Table,
  Field,
  Instrument,
  RetryPanel,
  Skeleton,
} from "../components/ui";
import { Spark, PriceChart, type BarData } from "../components/Charts";
import { useDesk, selection, useTrade } from "../stores/desk";
import { action, useData } from "../services/api";
import { money, percent, intervals } from "../../../../packages/shared";
import { fees } from "../../../../packages/engine/accounting";
import { eligible } from "../../../../packages/engine/matching";
import { SessionControls } from "./Research";
import { indicator, names } from "../../../../packages/engine/indicators";
import { Records } from "./Portfolio";
export function Movement({ n }: { n: number }) {
  return <span className={n >= 0 ? "up" : "down"}>{percent(n)}</span>;
}
export function Watch({ short = false }) {
  const current = selection((s) => s.symbol);
  const { lists, stocks } = useDesk(),
    chosen = selection((s) => s.list),
    trade = useTrade();
  const list = lists.find((l: any) => l.id === chosen) || lists[0],
    path = "/watchlists/" + list.id;
  const [q, set] = useState(""),
    [edit, open] = useState(""),
    [name, rename] = useState("");
  const drag = useRef(0);
  async function save() {
    const v = await action(
      edit === "New" ? "/watchlists" : path,
      { name },
      "Saved",
      edit === "New" ? "POST" : "PATCH",
    );
    if (v) {
      if (v.id) selection.setState({ list: v.id });
      open("");
    }
  }
  function reorder(target: number, source = drag.current) {
    const items = list.watchItems.map((i: any) => i.id);
    items.splice(target, 0, ...items.splice(source, 1));
    action(path, { items }, "", "PATCH");
  }
  return (
    <section className={"panel stack watch" + (short ? " glance" : "")}>
      <div className="row between">
        <select
          aria-label="Watchlist"
          value={list.id}
          onChange={(e) => selection.setState({ list: e.target.value })}
        >
          {lists.map((l: any) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
        {short && (
          <Link to="/app/watchlist" className="minor-link">
            View all <ArrowRight size={14} />
          </Link>
        )}
        {!short && (
          <div className="row">
            <button
              title="Rename watchlist"
              onClick={() => {
                open("Rename");
                rename(list.name);
              }}
            >
              <Pencil size={15} />
            </button>
            <button
              title="New watchlist"
              onClick={() => {
                open("New");
                rename("");
              }}
            >
              <Plus size={17} />
            </button>
          </div>
        )}
      </div>
      {!short && (
        <label className="find-stock">
          <Search size={15} />
          <input
            className="control"
            placeholder="Find and add stocks"
            value={q}
            onChange={(e) => set(e.target.value)}
          />
        </label>
      )}
      {q &&
        stocks
          .filter((s: any) =>
            (s.symbol + s.name).toLowerCase().includes(q.toLowerCase()),
          )
          .slice(0, 6)
          .map((s: any) => (
            <button
              className="match-stock"
              key={s.id}
              onClick={() => {
                action(
                  path + "/stocks",
                  { symbol: s.symbol },
                  "Added to watchlist",
                );
                set("");
              }}
            >
              + {s.symbol}
            </button>
          ))}
      {q &&
        !stocks.some((s: any) =>
          (s.symbol + s.name).toLowerCase().includes(q.toLowerCase()),
        ) && <small className="empty">No matching stocks</small>}
      <div className="quotes">
        {list.watchItems
          .slice(0, short ? 5 : 100)
          .map(({ stock }: any, i: number) => {
            const s = stocks.find((x: any) => x.symbol === stock.symbol);
            return (
              s && (
                <div
                  className={
                    "quote" + (s.symbol === current ? " selected" : "")
                  }
                  key={s.id}
                  draggable={!short}
                  onDragStart={() => (drag.current = i)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => reorder(i)}
                >
                  {!short && <GripVertical size={13} />}
                  <button
                    className="quote-link"
                    title="Open chart"
                    onClick={() => trade(s.symbol)}
                  >
                    <Instrument symbol={s.symbol} />
                    <span className="quote-name">
                      <strong>{s.symbol}</strong>
                      <small>{s.name}</small>
                    </span>
                    <Spark data={s.spark} />
                    <div className="quote-value">
                      <span>{money(s.close)}</span>
                      <Movement n={s.pct} />
                    </div>
                  </button>
                  {!short && (
                    <div className="quote-actions">
                      <div className="flex flex-col">
                        <button
                          aria-label={"Move " + s.symbol + " up"}
                          disabled={i === 0}
                          onClick={() => reorder(i - 1, i)}
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          aria-label={"Move " + s.symbol + " down"}
                          disabled={i === list.watchItems.length - 1}
                          onClick={() => reorder(i + 1, i)}
                        >
                          <ArrowDown size={13} />
                        </button>
                      </div>
                      <button
                        aria-label={"Remove " + s.symbol}
                        title="Remove stock"
                        onClick={() =>
                          action(
                            path + "/stocks/" + s.symbol,
                            {},
                            "Removed",
                            "DELETE",
                          )
                        }
                      >
                        <X size={14} />
                      </button>
                    </div>
                  )}
                </div>
              )
            );
          })}
      </div>
      {!list.watchItems.length && (
        <p className="empty">Add a stock to start watching</p>
      )}
      {edit && (
        <Modal title={edit + " watchlist"} close={() => open("")}>
          <Field label="Name">
            <input value={name} onChange={(e) => rename(e.target.value)} />
          </Field>
          <Button onClick={save}>Save</Button>
        </Modal>
      )}
    </section>
  );
}
function Ticket({ s }: { s: any }) {
  const { base, available, holdings, rates, run } = useDesk(),
    { side, product } = selection();
  const [qty, set] = useState(1),
    [type, kind] = useState("MARKET"),
    [price, limit] = useState(s.close / 100),
    [review, confirm] = useState<any>(),
    [busy, pending] = useState(false);
  const held = holdings.find(
      (h: any) => h.stockId === s.id && h.product === product,
    ),
    buy = side === "BUY";
  const p = type === "MARKET" ? s.close : Math.round(price * 100),
    valid =
      Number.isSafeInteger(qty) &&
      qty > 0 &&
      qty <= 1000000 &&
      Number.isSafeInteger(p) &&
      p > 0 &&
      p <= 1e10,
    immediate = valid && eligible(side, type, BigInt(s.close), BigInt(p)),
    val = valid ? (immediate ? s.close : p) * qty : 0,
    charges = Number(fees(BigInt(val), rates).fee);
  async function preview() {
    if (busy) return;
    pending(true);
    const body = {
      side,
      product,
      type,
      qty,
      symbol: s.symbol,
      seq: run.seq,
      ...(type === "MARKET" ? {} : { price: p }),
    };
    const v = await action(base + "/orders/preview", body, "");
    pending(false);
    if (v)
      confirm({
        body: { ...body, seq: v.seq, expectedQuote: v.quote },
        v,
        key: crypto.randomUUID(),
      });
  }
  async function place() {
    pending(true);
    const r = await action(
      base + "/orders",
      review.body,
      "Paper order submitted",
      "POST",
      review.key,
    );
    pending(false);
    if (r || run.seq !== review.body.seq) confirm(null);
  }
  return (
    <section data-side={side} className="panel stack ticket">
      <div className="row between ticket-heading">
        <h3>Order ticket</h3>
        <small>
          <ShieldCheck size={14} /> Paper
        </small>
      </div>
      <Tabs
        items={["BUY", "SELL"]}
        value={side}
        onSelect={(v) => {
          selection.setState({ side: v });
          kind("MARKET");
        }}
      />
      <div className="row between ticket-symbol">
        <b>
          {s.symbol}
          <small>{s.name}</small>
        </b>
        <span className="mono">{money(s.close)}</span>
      </div>
      <Tabs
        items={["DELIVERY", "INTRADAY"]}
        value={product}
        onSelect={(product) => selection.setState({ product })}
      />
      <Field label="Order type">
        <select value={type} onChange={(e) => kind(e.target.value)}>
          <option value="MARKET">Market</option>
          <option value="LIMIT">Limit</option>
          {!buy && <option value="STOP">Stop-loss</option>}
        </select>
      </Field>
      <div className="field">
        Quantity
        <div className="qty">
          <button title="Decrease" onClick={() => set(Math.max(1, qty - 1))}>
            <Minus size={16} />
          </button>
          <input
            aria-label="Quantity"
            type="number"
            min={1}
            value={qty || ""}
            onChange={(e) => set(+e.target.value)}
          />
          <button title="Increase" onClick={() => set(qty + 1)}>
            <Plus size={16} />
          </button>
        </div>
      </div>
      {type !== "MARKET" && (
        <Field label={type === "LIMIT" ? "Limit price" : "Trigger price"}>
          <input
            type="number"
            min=".05"
            step=".05"
            value={price || ""}
            onChange={(e) => limit(+e.target.value)}
          />
        </Field>
      )}
      <div className="costs">
        {[
          ["Available cash", money(available)],
          ["Free shares", (held?.qty || 0) - (held?.reserved || 0)],
          ["Order value", money(val)],
          ["Estimated fees", money(charges)],
          [
            buy ? "Total debit" : "Proceeds",
            money(val + (buy ? charges : -charges)),
          ],
        ].map(([label, v]) => (
          <div className="row between" key={label}>
            <small>{label}</small>
            <span className="mono">{v}</span>
          </div>
        ))}
      </div>
      <small>
        Simulated fees ·{" "}
        {rates.reduce((a: number, b: number) => a + b, 0) / 100}% per fill
      </small>
      {type !== "MARKET" && (
        <small>Enter a positive price in {money(s.tick)} steps.</small>
      )}
      {buy && !s.active ? (
        <small className="down">Purchases are disabled for this stock.</small>
      ) : product === "INTRADAY" && run.minute >= 365 ? (
        <small>Intraday square-off has started.</small>
      ) : null}
      <Button
        className={buy ? "primary" : "sell"}
        disabled={
          busy ||
          !valid ||
          (buy && !s.active) ||
          (product === "INTRADAY" && run.minute >= 365) ||
          (type !== "MARKET" &&
            (price <= 0 ||
              Math.abs(price * 100 - p) > 1e-7 ||
              p % s.tick !== 0)) ||
          run.minute < 0 ||
          run.minute >= 375
        }
        onClick={preview}
      >
        Review order <ArrowRight size={16} />
      </Button>
      {review && (
        <Modal title="Confirm paper order" close={() => confirm(null)}>
          <div className="review-head row">
            <Instrument symbol={review.body.symbol} />
            <strong>{review.body.symbol}</strong>
            <span className={"state " + review.body.side.toLowerCase()}>
              {review.body.side}
            </span>
            <small>
              {review.body.type} · {review.body.product}
            </small>
          </div>
          <div className="costs confirmation">
            <div className="row between">
              <small>Quantity</small>
              <span className="mono">{review.body.qty}</span>
            </div>
            {review.body.price && (
              <div className="row between">
                <small>
                  {review.body.type === "STOP" ? "Trigger" : "Limit"}
                </small>{" "}
                <span className="mono">{money(review.body.price)}</span>
              </div>
            )}
            <div className="row between">
              <small>Quote</small>
              <span className="mono">{money(review.v.quote)}</span>
            </div>
            <div className="row between">
              <small>Estimated fees</small>
              <span className="mono">{money(review.v.fee)}</span>
            </div>
            <div className="row between">
              <small>
                Estimated {review.body.side === "BUY" ? "debit" : "proceeds"}
              </small>
              <span className="mono">{money(review.v.total)}</span>
            </div>
          </div>
          <small>
            {review.v.immediate
              ? "Ready to fill at the reviewed quote."
              : "Pending until the condition is met. The actual fill price may differ."}
          </small>
          {(s.close !== review.v.quote || run.seq - review.body.seq > 2) && (
            <p className="down" role="alert">
              Quote expired. Close and review again.
            </p>
          )}
          <Button
            className={review.body.side === "BUY" ? "primary" : "sell"}
            disabled={
              busy ||
              s.close !== review.v.quote ||
              run.seq - review.body.seq > 2
            }
            onClick={place}
          >
            <Check size={16} /> Confirm paper order
          </Button>
        </Modal>
      )}
    </section>
  );
}
export function Trading({ page }: { page: string }) {
  const { stocks, lists, base, trades, orders, run } = useDesk(),
    { symbol, list } = selection(),
    trade = useTrade();
  const [q, search] = useState(""),
    [tab, select] = useState("Positions"),
    [interval, change] = useState("1m"),
    [style, toggle] = useState("Candles"),
    [sheet, open] = useState(false),
    [inspected, inspect] = useState<BarData | null>(null);
  const s = stocks.find((s: any) => s.symbol === symbol) || stocks[0],
    terminal = page === "Trading Terminal",
    wl = lists.find((l: any) => l.id === list) || lists[0];
  const [enabled, enable] = useState<string[]>([]),
    [period, adjust] = useState(12),
    [slow, changeSlow] = useState(26);
  const candles = useData(
    base +
      "/candles?symbol=" +
      s.symbol +
      "&interval=" +
      ({ "1h": 60, "1D": 375 }[interval] || parseInt(interval)),
    terminal,
  );
  const overlays = useMemo(
    () =>
      candles.data
        ? enabled.flatMap((name, i) =>
            indicator(candles.data, name, period, slow).map((values, j) => ({
              values,
              name: j ? "" : name,
              color: ["#639ffa", "#ffb551", "#b184ed", "#49e3ce"][(i + j) % 4],
              pane: ["RSI", "MACD"].includes(name)
                ? 1 +
                  enabled
                    .filter((n) => ["RSI", "MACD"].includes(n))
                    .indexOf(name)
                : 0,
            })),
          )
        : [],
    [candles.data, enabled, period, slow],
  );
  if (page === "Watchlist") return <Watch />;
  if (!terminal)
    return (
      <section className="panel stack">
        <input
          className="control"
          placeholder="Filter by stock or sector"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <Table
          head={[
            "Symbol",
            "Price",
            "Change",
            "Company",
            "Sector",
            "Volume",
            "Trend",
            "Watch",
          ]}
          rows={stocks
            .filter((s: any) =>
              (s.name + s.symbol + s.sector)
                .toLowerCase()
                .includes(q.toLowerCase()),
            )
            .map((s: any) => {
              const has = wl.watchItems.some(
                (w: any) => w.stock.symbol === s.symbol,
              );
              return [
                <button
                  className="ticker row"
                  title="Open chart"
                  onClick={() => trade(s.symbol)}
                >
                  <Instrument symbol={s.symbol} />
                  {s.symbol}
                </button>,
                money(s.close),
                <Movement n={s.pct} />,
                s.name,
                s.sector,
                s.volume,
                <Spark data={s.spark} />,
                <button
                  title={(has ? "Remove " : "Watch ") + s.symbol}
                  onClick={() =>
                    action(
                      "/watchlists/" +
                        wl.id +
                        "/stocks" +
                        (has ? "/" + s.symbol : ""),
                      { symbol: s.symbol },
                      "Watchlist updated",
                      has ? "DELETE" : "POST",
                    )
                  }
                >
                  <Star size={17} fill={has ? "var(--mint)" : "none"} />
                </button>,
              ];
            })}
        />
      </section>
    );
  const ticket = <Ticket key={s.id} s={s} />;
  return (
    <>
      <div className="row between page-title terminal-title">
        <h1>{page}</h1>
        <Button className="primary trade-mobile" onClick={() => open(true)}>
          Trade {s.symbol}
        </Button>
      </div>
      <div className="terminal">
        <Watch />
        <section className="panel stack price">
          <div className="row price-title">
            <Instrument symbol={s.symbol} />
            <h3>
              {s.symbol}
              <small>{s.name}</small>
            </h3>
            <strong className="mono">
              {money(s.close)} <Movement n={s.pct} />
            </strong>
            <button
              title="Fullscreen"
              onClick={(e) =>
                document.fullscreenElement
                  ? document.exitFullscreen()
                  : e.currentTarget.closest("section")?.requestFullscreen()
              }
            >
              <Maximize2 size={16} />
            </button>
          </div>
          <div className="row between">
            <Tabs
              items={intervals.map((i) =>
                i === 375 ? "1D" : i === 60 ? "1h" : i + "m",
              )}
              value={interval}
              onSelect={change}
            />
            <Tabs items={["Candles", "Line"]} value={style} onSelect={toggle} />
          </div>
          <div
            className="ohlc"
            data-inspecting={!!inspected}
            title={
              inspected ? "Selected candle · IST" : "Session OHLC and volume"
            }
          >
            {[
              ["O", money((inspected ?? s).open)],
              ["H", money((inspected ?? s).high)],
              ["L", money((inspected ?? s).low)],
              ["C", money((inspected ?? s).close)],
              ["Vol", (inspected ?? s).volume.toLocaleString("en-IN")],
            ].map(([key, value]) => (
              <span key={key}>
                <small>{key}</small>
                {value}
              </span>
            ))}
          </div>
          <details>
            <summary>
              <SlidersHorizontal size={14} /> Indicators · {enabled.length}{" "}
              active
            </summary>
            <div className="row">
              {names.map((n) => (
                <label key={n}>
                  <input
                    type="checkbox"
                    checked={enabled.includes(n)}
                    onChange={() =>
                      enable(
                        enabled.includes(n)
                          ? enabled.filter((x) => x !== n)
                          : [...enabled, n],
                      )
                    }
                  />{" "}
                  {n}
                </label>
              ))}
              <Field label="Period">
                <input
                  className="w-20"
                  type="number"
                  value={period}
                  onChange={(e) =>
                    adjust(
                      Math.max(2, Math.min(100, Math.floor(+e.target.value))),
                    )
                  }
                />
              </Field>
              <Field label="Slow">
                <input
                  className="w-20"
                  type="number"
                  value={slow}
                  onChange={(e) =>
                    changeSlow(
                      Math.max(3, Math.min(150, Math.floor(+e.target.value))),
                    )
                  }
                />
              </Field>
            </div>
          </details>
          {candles.isError ? (
            <RetryPanel label="Chart" queries={[candles]} />
          ) : candles.data ? (
            <PriceChart
              overlays={overlays}
              onInspect={inspect}
              key={s.id + interval + run.id}
              candles={candles.data}
              trades={trades.filter((t: any) => t.stockId === s.id)}
              pending={orders.filter(
                (t: any) => t.stockId === s.id && t.status === "OPEN",
              )}
              line={style === "Line"}
            />
          ) : (
            <Skeleton />
          )}
          <small>
            <a href="https://www.tradingview.com/">
              Lightweight Charts™ © 2026 TradingView, Inc.
            </a>{" "}
            · Day {run.day + 1}
          </small>
          <SessionControls />
        </section>
        {ticket}
      </div>
      {sheet && (
        <Modal title="Paper order" close={() => open(false)}>
          {ticket}
        </Modal>
      )}
      <section className="panel stack activity-feed">
        <Tabs
          items={[
            "Positions",
            "Holdings",
            "Open orders",
            "Executed orders",
            "Trade History",
            "Cash ledger",
          ]}
          value={tab}
          onSelect={select}
        />
        <Records key={tab} page={tab} />
      </section>
    </>
  );
}
