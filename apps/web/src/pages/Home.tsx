import { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Play,
  Menu,
  Wallet,
  CandlestickChart,
  Activity,
  ChartPie,
  FlaskConical,
  ShieldCheck,
  NotebookPen,
  ChartColumn,
  Plus,
  ChevronDown,
  Maximize2,
  ChartNoAxesCombined,
} from "lucide-react";
import { Logo, demo } from "./Auth";
import { useData } from "../services/api";
import { Skeleton, Button, Modal, Tabs } from "../components/ui";
import { PriceChart, Spark } from "../components/Charts";
import { money, percent } from "../../../../packages/shared";
import "../styles/home.css";
const features = [
  [
    Wallet,
    "Virtual trading",
    "Place market, limit and stop-loss orders with ₹10 lakh in paper funds.",
  ],
  [
    CandlestickChart,
    "Interactive charts",
    "Study candles, volume and six technical indicators.",
  ],
  [
    Activity,
    "Market simulation",
    "Practise across eight scenarios, from sideways sessions to recovery rallies.",
  ],
  [
    ChartPie,
    "Portfolio management",
    "Track holdings, cash and open positions in one account.",
  ],
  [
    FlaskConical,
    "Strategy backtesting",
    "Test rules against completed synthetic sessions with fees and slippage.",
  ],
  [
    ShieldCheck,
    "Risk management",
    "Size a position and plan exits with the risk calculator.",
  ],
  [
    NotebookPen,
    "Trading journal",
    "Review fills, record decisions and spot recurring mistakes.",
  ],
  [
    ChartColumn,
    "Performance analytics",
    "Follow your equity curve, drawdowns and win rate.",
  ],
] as const;
function Preview() {
  const [symbol, set] = useState("NILA"),
    [interval, change] = useState("1m"),
    [line, toggle] = useState(false),
    [expand, enlarge] = useState(false);
  const { data, error } = useData(
    "/preview?symbol=" + symbol + "&interval=" + parseInt(interval),
  );
  const chart = (
    <div className="preview">
      <div className="row between">
        <div className="row">
          <span className="company">{symbol[0]}</span>
          <div>
            <div className="picker">
              <select
                aria-label="Preview stock"
                value={symbol}
                onChange={(e) => set(e.target.value)}
              >
                {["NILA", "AROHA", "TARA", "KAVERI", "NEER"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <ChevronDown size={15} />
            </div>
            <span className="muted">{data?.name}</span>
          </div>
        </div>
        <div className="text-right">
          <strong>{data ? money(data.close) : "—"}</strong>
          {data && (
            <div className={data.pct >= 0 ? "up" : "down"}>
              {data.pct > 0 ? "+" : ""}
              {money(data.change)} ({percent(data.pct)})
            </div>
          )}
        </div>
      </div>
      <div className="row between tools">
        <Tabs
          items={["1m", "5m", "15m", "30m"]}
          value={interval}
          onSelect={change}
        />
        <div className="row">
          <button aria-label="Toggle chart type" onClick={() => toggle(!line)}>
            {line ? (
              <CandlestickChart size={18} />
            ) : (
              <ChartNoAxesCombined size={18} />
            )}
          </button>
          <button aria-label="Expand chart" onClick={() => enlarge(!expand)}>
            <Maximize2 size={16} />
          </button>
        </div>
      </div>
      {data ? (
        <PriceChart
          candles={data.candles}
          line={line}
          height={expand ? 440 : 286}
        />
      ) : error ? (
        <div className="empty">Preview unavailable</div>
      ) : (
        <Skeleton />
      )}
      <div className="row between chartfoot">
        <span>
          <i /> Simulated market
        </span>
        <span>IST · {interval} candles</span>
      </div>
    </div>
  );
  return (
    <>
      {chart}
      {expand && (
        <Modal title="Market preview" close={() => enlarge(false)}>
          {chart}
        </Modal>
      )}
    </>
  );
}
export function Home() {
  const [menu, show] = useState(false);
  const { data } = useData("/preview");
  const [view, setView] = useState("Gainers");
  const movers = (data?.movers ?? [])
    .filter((s: any) =>
      view === "Gainers" ? s.pct > 0 : view === "Losers" ? s.pct < 0 : true,
    )
    .sort((a: any, b: any) =>
      view === "Gainers"
        ? b.pct - a.pct
        : view === "Losers"
          ? a.pct - b.pct
          : b.volume - a.volume,
    )
    .slice(0, 5);
  return (
    <div className="home" id="home">
      <header>
        <div className="wrap row between">
          <Logo />
          <nav className={menu ? "open" : ""}>
            {[
              "Home",
              "Features",
              "How It Works",
              "Trading Simulator",
              "FAQ",
            ].map((n, i) => (
              <a
                onClick={() => show(false)}
                key={n}
                href={"#" + ["home", "features", "how", "simulator", "faq"][i]}
              >
                {n}
              </a>
            ))}
          </nav>
          <div className="row">
            <Link className="login" to="/login">
              Login
            </Link>
            <Link className="btn primary" to="/register">
              Get Started Free <ArrowRight size={16} />
            </Link>
            <button
              className="hamb"
              aria-label="Menu"
              onClick={() => show(!menu)}
            >
              <Menu />
            </button>
          </div>
        </div>
      </header>
      <div className="hero-bg">
        <main className="wrap hero">
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
          >
            <span className="badge">
              <i />
              Simulation • Virtual Money
            </span>
            <h1>
              Master the Market.
              <br />
              <span>
                Trade Without <br />
                the Risk.
              </span>
            </h1>
            <p>
              Practise stock trading with ₹10 lakh in virtual capital, explore
              simulated market conditions and improve your trading skills
              through powerful analytics.
            </p>
            <div className="row">
              <Link className="btn primary" to="/register">
                Start Trading Free <ArrowRight size={19} />
              </Link>
              <Button onClick={demo}>
                <Play size={17} />
                Explore Demo
              </Button>
            </div>
          </motion.div>
          <Preview />
        </main>
      </div>
      <div className="tape">
        <div className="wrap">
          {data?.indices.map((s: any) => (
            <div key={s.name}>
              <div>
                <small>{s.name}</small>
                <div>
                  {s.value.toLocaleString("en-IN", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}{" "}
                  <span className={s.pct >= 0 ? "up" : "down"}>
                    {percent(s.pct)}
                  </span>
                </div>
              </div>
              <Spark data={s.spark} />
            </div>
          ))}
        </div>
      </div>
      <section className="wrap" id="features">
        <b>FEATURES</b>
        <h2>Everything you need to practise</h2>
        <div className="cards">
          {features.map(([Icon, title, copy]) => (
            <article key={title} className="panel">
              <Icon />
              <h3>{title}</h3>
              <p>{copy}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="wrap" id="how">
        <b>HOW IT WORKS</b>
        <h2>From your first order to your first review</h2>
        <div className="cards">
          {[
            "Create your account",
            "Receive ₹10 lakh virtual capital",
            "Start practising trades",
            "Analyse your performance",
          ].map((x, i) => (
            <div key={x}>
              <strong>0{i + 1}</strong>
              <h3>{x}</h3>
            </div>
          ))}
        </div>
      </section>
      <section className="wrap" id="simulator">
        <div
          className="panel stack market-sample"
          aria-label="Dashboard preview"
        >
          <h3>Dashboard preview</h3>
          <small>Simulated session · Market movers</small>
          <Tabs
            items={["Gainers", "Losers", "Most active"]}
            value={view}
            onSelect={setView}
          />
          {movers.map((s: any) => (
            <div className="sample-line mono" key={s.symbol}>
              <strong>{s.symbol}</strong>
              <Spark data={s.spark} />
              <span>
                {view === "Most active"
                  ? s.volume.toLocaleString("en-IN") + " sh."
                  : money(s.close)}
              </span>
              <span className={s.pct >= 0 ? "up" : "down"}>
                {percent(s.pct)}
              </span>
            </div>
          ))}
          {data && !movers.length && <p>No matching stocks in this session.</p>}
        </div>
        <div className="simulator-copy">
          <b>TRADING SIMULATOR</b>
          <h2>Replay a market session at your own pace</h2>
          <p>
            Trade fictional companies as new candles unfold. Pause, step forward
            or speed through a full session. Each replay has its own wallet so
            you can compare decisions across attempts.
          </p>
          <Button onClick={demo}>
            Explore demo dashboard <ArrowRight size={16} />
          </Button>
        </div>
      </section>
      <section className="wrap" id="faq">
        <b>FAQ</b>
        <h2>Frequently asked questions</h2>
        {[
          [
            "Is this real money?",
            "All balances are virtual. TradeX never sends orders to an exchange or accepts deposits.",
          ],
          [
            "Where do prices come from?",
            "TradeX generates fictional prices from a seeded model with market, sector and company movements.",
          ],
          [
            "When can I practise?",
            "Start anytime, including weekends. Sessions follow a simulated 09:15 to 15:30 IST trading day.",
          ],
          [
            "Can I try it without signing up?",
            "Explore Demo gives you a private, temporary account lasting four hours.",
          ],
        ].map(([q, a]) => (
          <details key={q}>
            <summary>
              {q}
              <Plus size={18} />
            </summary>
            <p>{a}</p>
          </details>
        ))}
      </section>
      <section className="wrap">
        <h2>Ready to practise?</h2>
        <Link className="btn primary" to="/register">
          Start Trading Free <ArrowRight size={16} />
        </Link>
      </section>
      <footer className="wrap row between">
        <Logo />
        <small>Educational simulation • Virtual Money</small>
        <a href="https://www.tradingview.com/">
          Lightweight Charts™ © 2026 TradingView, Inc.
        </a>
      </footer>
    </div>
  );
}
