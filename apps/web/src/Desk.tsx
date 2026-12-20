import { useEffect, useState } from "react";
import { Link, Navigate, NavLink, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  ChartCandlestick,
  Monitor,
  Star,
  BriefcaseBusiness,
  Layers,
  Activity,
  ListOrdered,
  History,
  Wallet,
  Rewind,
  FlaskConical,
  NotebookPen,
  ChartColumn,
  Calculator,
  Trophy,
  Medal,
  Bell,
  Settings,
  CircleHelp,
  Shield,
  LogOut,
  Menu,
  Sun,
  Moon,
  Search,
  PanelLeftClose,
  ChevronDown,
  Zap,
  Command,
  Radio,
  X,
} from "lucide-react";
import { io } from "socket.io-client";
import { Logo } from "./pages/Auth";

import { logout, action, cache, useData, toast } from "./services/api";
import { Context, selection, useTrade, chooseRun } from "./stores/desk";
import { money, percent, routes, pathFor, ist } from "../../../packages/shared";
import { Trading } from "./pages/Trading";
import { Community } from "./pages/Community";
import { Research } from "./pages/Research";
import { Journal } from "./pages/Journal";
import { Portfolio } from "./pages/Portfolio";
import { Button, Skeleton } from "./components/ui";
const icons = [
  LayoutDashboard,
  ChartCandlestick,
  Monitor,
  Star,
  BriefcaseBusiness,
  Layers,
  Activity,
  ListOrdered,
  History,
  Wallet,
  Rewind,
  FlaskConical,
  NotebookPen,
  ChartColumn,
  Calculator,
  Trophy,
  Medal,
  Bell,
  Settings,
  CircleHelp,
  Shield,
];
export default function Desk() {
  const { pathname } = useLocation(),
    page = routes.find((t) => pathFor(t) === pathname);
  const [open, menu] = useState(false),
    [compact, fold] = useState(false),
    [pop, show] = useState(""),
    [q, search] = useState(""),
    [online, connect] = useState(false);
  const me = useData("/auth/me"),
    runs = useData("/runs"),
    lists = useData("/watchlists"),
    counts = useData("/notifications/unread-count"),
    notices = useData("/notifications");
  const chosen = selection((s) => s.run),
    run = chosen || runs.data?.[0]?.id;
  const base = "/runs/" + run,
    snap = useData(base + "/snapshot", !!run),
    d = snap.data,
    u = me.data;
  const trade = useTrade(),
    light = u?.profile.theme === "light";
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        document.querySelector<HTMLInputElement>(".search input")?.focus();
      }
      if (e.key === "Escape") {
        menu(false);
        show("");
        search("");
      }
    }
    function outside(e: PointerEvent) {
      if (!(e.target instanceof Element)) return;
      if (!e.target.closest(".header-actions")) show("");
      if (!e.target.closest(".search")) search("");
    }
    window.addEventListener("keydown", shortcut);
    window.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("keydown", shortcut);
      window.removeEventListener("pointerdown", outside);
    };
  }, []);
  useEffect(() => {
    if (new URLSearchParams(location.search).get("verification") === "failed") {
      toast(
        "Account created. Email delivery failed. Resend verification from Settings.",
        true,
      );
      history.replaceState(history.state, "", location.pathname);
    }
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("light", light);
    return () => document.documentElement.classList.remove("light");
  }, [light]);
  useEffect(() => {
    menu(false);
    show("");
    search("");
  }, [pathname]);
  useEffect(() => {
    if (!run) return;
    let seq = -1;
    const received = new Set<string>();
    const socket = io({ auth: { run }, transports: ["websocket"] });
    const refresh = (reconnecting = false) => {
      cache.invalidateQueries({
        predicate: (v) =>
          String(v.queryKey[0]).startsWith(base) ||
          (reconnecting &&
            (String(v.queryKey[0]).startsWith("/alerts") ||
              String(v.queryKey[0]).startsWith("/notifications"))),
      });
    };
    const refreshJournal = () =>
      cache.invalidateQueries({ queryKey: ["/journal?run=" + run] });
    socket.on("order:executed", refreshJournal);
    socket.on("connect", () => {
      refreshJournal();
      connect(true);
      refresh(true);
    });
    socket.on("disconnect", (reason) => {
      connect(false);
      if (reason === "io server disconnect")
        cache.invalidateQueries({ queryKey: ["/auth/me"] });
    });
    socket.on("connect_error", () => {
      connect(false);
      cache.invalidateQueries({ queryKey: ["/auth/me"] });
    });
    socket.on("alert:triggered", () =>
      cache.invalidateQueries({
        predicate: (q) => String(q.queryKey[0]).startsWith("/alerts"),
      }),
    );
    socket.on("notification:new", (e) => {
      const key = [e.runId, e.seq, e.ordinal].join("/");
      if (received.has(key)) return;
      received.add(key);
      if (received.size > 256) received.delete(received.values().next().value!);
      if (e.data?.message) {
        toast(e.data.message);
        cache.invalidateQueries({
          predicate: (q) => String(q.queryKey[0]).startsWith("/notifications"),
        });
      }
    });
    socket.on("simulation:status", (e) => {
      // Each query can finish at a different time. A fresh snapshot alone
      // doesn't guarantee candles and analytics have also been refreshed.
      if (e.seq > seq) {
        seq = e.seq;
        refresh();
      }
    });
    // Release the live connection before a document reload. Revalidate account
    // state if a browser restores an old authenticated page from its page cache.
    const hide = () => socket.disconnect();
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) location.reload();
    };
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    return () => {
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
      socket.disconnect();
      connect(false);
    };
  }, [run]);
  if ([me, runs, snap, lists].some((s) => s.error))
    return (
      <main className="auth">
        <Button onClick={() => location.reload()}>Disconnected · Retry</Button>
      </main>
    );
  if (!u || !d || !lists.data) return <Skeleton workspace />;
  if (!page || (page === "Admin Panel" && u.role !== "ADMIN"))
    return <Navigate to="/app/dashboard" replace />;
  const links = routes.slice(0, u.role === "ADMIN" ? 21 : 20).map((n, i) => {
    const Icon = icons[i];
    return (
      <NavLink onClick={() => menu(false)} key={n} to={pathFor(n)} title={n}>
        <Icon size={17} />
        <span>{n}</span>
      </NavLink>
    );
  });
  const unread = counts.data?.count;
  return (
    <Context.Provider
      value={{
        ...d,
        base,
        lists: lists.data,
        me: u,
        runs: runs.data,
        notices: notices.data || [],
      }}
    >
      <div
        className={
          "desk " + (compact ? "compact " : "") + (open ? "opened" : "")
        }
      >
        {open && (
          <button
            className="shade"
            aria-label="Close navigation"
            onClick={() => menu(false)}
          />
        )}
        <aside aria-label="Workspace navigation">
          <div className="row between">
            <Logo />
            <button
              className="mobile"
              aria-label="Dismiss navigation"
              onClick={() => menu(false)}
            >
              <X size={18} />
            </button>
            <button
              className="rail-toggle"
              title={compact ? "Expand" : "Collapse"}
              onClick={() => fold(!compact)}
            >
              <PanelLeftClose size={18} />
            </button>
          </div>
          <nav>
            {["Trading", "Account", "Research", "Community", "System"].map(
              (label, i) => {
                const stops = [0, 4, 10, 15, 18, links.length];
                return (
                  <div key={label} className="link-group">
                    <small>{label}</small>
                    {links.slice(stops[i], stops[i + 1])}
                  </div>
                );
              },
            )}
            <button className="signout" onClick={logout} title="Logout">
              <LogOut size={17} />
              <span>Logout</span>
            </button>
          </nav>
        </aside>
        <div className="workspace">
          <header>
            <div className="row between mast">
              <button
                className="mobile"
                aria-label="Navigation"
                onClick={() => menu(true)}
              >
                <Menu size={21} />
              </button>
              <div className="search">
                <Search size={17} />
                <input
                  aria-label="Search stocks"
                  placeholder="Search stocks or symbols"
                  value={q}
                  onChange={(e) => search(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") search("");
                  }}
                />
                {!q && (
                  <kbd>
                    <Command size={11} /> K
                  </kbd>
                )}
                {q && (
                  <div className="pop">
                    {d.stocks
                      .filter((s: any) =>
                        (s.symbol + s.name)
                          .toLowerCase()
                          .includes(q.toLowerCase()),
                      )
                      .slice(0, 8)
                      .map((s: any) => (
                        <button
                          key={s.symbol}
                          onClick={() => {
                            trade(s.symbol);
                            search("");
                          }}
                        >
                          {s.symbol} · {s.name}
                        </button>
                      ))}
                    {!d.stocks.some((s: any) =>
                      (s.symbol + s.name)
                        .toLowerCase()
                        .includes(q.toLowerCase()),
                    ) && <p role="status">No matching stocks</p>}
                    <Link to="/app/markets">All markets →</Link>
                  </div>
                )}
              </div>
              <span
                className={
                  "clock " +
                  (online ? (d.status === "Paused" ? "paused" : "up") : "down")
                }
              >
                {online ? d.status : "Offline"} · {ist(d.time)} IST
              </span>
              <div className="row header-actions">
                <span className="desktop muted cash-balance">
                  Available <strong>{money(d.available)}</strong>
                </span>
                <button
                  title="Toggle theme"
                  onClick={() =>
                    action(
                      "/users/preferences",
                      { theme: light ? "dark" : "light" },
                      "",
                      "PATCH",
                    )
                  }
                >
                  {light ? <Moon size={18} /> : <Sun size={18} />}
                </button>
                <button
                  className="relative"
                  title="Notifications"
                  onClick={() => show(pop === "bell" ? "" : "bell")}
                >
                  <Bell size={19} />
                  {!!unread && <small className="count">{unread}</small>}
                </button>
                <button
                  className="avatar"
                  aria-label="Profile"
                  onClick={() => show(pop === "profile" ? "" : "profile")}
                >
                  <b>
                    {u.profile.name
                      .split(" ")
                      .slice(0, 2)
                      .map((n: string) => n[0])
                      .join("")
                      .toUpperCase()}
                  </b>
                  <ChevronDown size={13} />
                </button>
                {pop && (
                  <div className="pop right">
                    {pop === "bell" ? (
                      <>
                        <strong>Notifications</strong>
                        {!notices.data?.length && (
                          <small>You’re up to date</small>
                        )}
                        {notices.data?.slice(0, 5).map((n: any) => (
                          <button
                            key={n.id}
                            onClick={() =>
                              action(
                                "/notifications/" + n.id + "/read",
                                {},
                                "",
                                "PATCH",
                              )
                            }
                          >
                            {!n.read && "• "}
                            {n.message}
                          </button>
                        ))}
                        <Link to="/app/notifications">All notifications →</Link>
                      </>
                    ) : (
                      <>
                        <Link to="/app/settings">
                          {u.profile.name} · Settings
                        </Link>
                        <button onClick={logout}>Logout</button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
            <div className="row between subbar">
              <b>
                <Radio size={14} /> Simulation • Virtual Money
              </b>
              <div className="row desktop">
                {d.indices.map((i: any) => (
                  <span key={i.name}>
                    {i.name}{" "}
                    <span className={i.pct >= 0 ? "up" : "down"}>
                      {percent(i.pct)}
                    </span>
                  </span>
                ))}
              </div>
              <div className="session-picker">
                <select
                  aria-label="Active session"
                  value={run}
                  onChange={(e) => chooseRun(e.target.value)}
                >
                  {runs.data.map((r: any, i: number) => (
                    <option key={r.id} value={r.id}>
                      {i + 1}. {r.name}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} />
              </div>
            </div>
          </header>
          <main className="stack" key={run} data-page={page}>
            {page !== "Trading Terminal" && (
              <div className="row between page-title">
                <h1>{page}</h1>
                <Button
                  className="primary"
                  onClick={() => trade(selection.getState().symbol)}
                >
                  <Zap size={15} /> Quick trade
                </Button>
              </div>
            )}
            {["Markets", "Trading Terminal", "Watchlist"].includes(page) ? (
              <Trading page={page} />
            ) : [10, 11, 14].includes(routes.indexOf(page)) ? (
              <Research page={page} />
            ) : ["Trading Journal", "Analytics"].includes(page) ? (
              <Journal page={page} />
            ) : routes.indexOf(page) >= 15 ? (
              <Community page={page} />
            ) : (
              <Portfolio key={page} page={page} />
            )}
          </main>
        </div>
        <nav className="bottom">{links.slice(0, 5)}</nav>
      </div>
    </Context.Provider>
  );
}
