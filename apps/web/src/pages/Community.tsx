import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  RetryPanel,
  Empty,
  Skeleton,
  Button,
  Field,
  Table,
} from "../components/ui";
import { useDesk, chooseRun } from "../stores/desk";
import { action, useData } from "../services/api";
import {
  money,
  percent,
  ist,
  pathFor,
  feeNames,
} from "../../../../packages/shared";
import { Stock } from "./Research";
import { Metrics } from "./Portfolio";
function Notices() {
  const [offset, move] = useState(0);
  const inbox = useData(
      offset ? "/notifications?offset=" + offset : "/notifications",
    ),
    notices = inbox.data ?? [];
  const { run } = useDesk(),
    alerts = useData("/alerts?run=" + run.id);
  const [type, set] = useState("ABOVE"),
    [symbol, stock] = useState("NILA"),
    [level, value] = useState("");
  if (inbox.isError || alerts.isError)
    return (
      <RetryPanel label="Alerts and notifications" queries={[inbox, alerts]} />
    );
  return (
    <>
      <section className="panel stack">
        <h3>One-time alerts</h3>
        <div className="inputs">
          <Stock value={symbol} onChange={stock} />
          <Field label="Condition">
            <select value={type} onChange={(e) => set(e.target.value)}>
              {["ABOVE", "BELOW", "MOVE", "DRAWDOWN"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
          <Field
            label={
              ["MOVE", "DRAWDOWN"].includes(type) ? "Percentage" : "Price (₹)"
            }
          >
            <input
              type="number"
              min=".01"
              step=".01"
              value={level}
              onChange={(e) => value(e.target.value)}
            />
          </Field>
        </div>
        <Button
          onClick={() =>
            action(
              "/alerts",
              { type, symbol, runId: run.id, level: Math.round(+level * 100) },
              "Alert created",
            )
          }
        >
          Create alert
        </Button>
        {alerts.data?.map((a: any) => (
          <div key={a.id} className="row between">
            {a.stock?.symbol || "Portfolio"} {a.type} {a.level / 100} ·{" "}
            {a.fired ? "Triggered" : "Active"}
            <button
              onClick={() => action("/alerts/" + a.id, {}, "Removed", "DELETE")}
            >
              Delete
            </button>
          </div>
        ))}
      </section>
      <section className="panel stack">
        <Button
          onClick={() =>
            action("/notifications/all/read", {}, "All read", "PATCH")
          }
        >
          Mark all as read
        </Button>
        {notices.length ? (
          notices.map((n: any) => (
            <div className="row between" key={n.id}>
              <div className={n.read ? "muted" : ""}>
                {n.message} <small>{ist(n.createdAt, true)}</small>
              </div>
              <div className="row">
                {!n.read && (
                  <button
                    className="up"
                    onClick={() =>
                      action(
                        "/notifications/" + n.id + "/read",
                        {},
                        "",
                        "PATCH",
                      )
                    }
                  >
                    Mark read
                  </button>
                )}
                <button
                  onClick={() =>
                    action("/notifications/" + n.id, {}, "Deleted", "DELETE")
                  }
                >
                  Delete
                </button>
              </div>
            </div>
          ))
        ) : (
          <Empty
            title="You’re up to date"
            hint="New fills, alerts and market events will appear here."
          />
        )}
        <Pages offset={offset} move={move} count={notices.length} />
      </section>
    </>
  );
}
function Settings() {
  const { me } = useDesk(),
    { profile } = me,
    sessions = useData("/auth/sessions"),
    [name, set] = useState(profile.name),
    [pendingNotify, setPendingNotify] = useState<boolean | null>(null);
  return (
    <div className="equal">
      <section className="panel stack">
        <h3>{me.guest ? "Guest · 4 hour session" : me.email}</h3>
        <Field label="Display name">
          <input value={name} onChange={(e) => set(e.target.value)} />
        </Field>
        <Button
          onClick={() =>
            action("/users/profile", { name }, "Name saved", "PATCH")
          }
        >
          Save profile
        </Button>
        <label>
          <input
            type="checkbox"
            checked={pendingNotify ?? profile.notify}
            disabled={pendingNotify !== null}
            onChange={async (e) => {
              const notify = e.target.checked;
              setPendingNotify(notify);
              try {
                await action(
                  "/users/preferences",
                  { notify },
                  "Saved",
                  "PATCH",
                );
              } finally {
                setPendingNotify(null);
              }
            }}
          />{" "}
          In-app notifications
        </label>
        {!me.verified && !me.guest && (
          <Button
            onClick={() => action("/auth/resend", {}, "Verification requested")}
          >
            Resend verification
          </Button>
        )}
        {!me.guest && (
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = e.currentTarget;
              if (
                await action(
                  "/auth/change-password",
                  Object.fromEntries(new FormData(f)),
                  "Password changed",
                )
              )
                f.reset();
            }}
          >
            <Field label="Current password">
              <input name="current" type="password" required />
            </Field>
            <Field label="New password">
              <input name="password" type="password" required minLength={10} />
            </Field>
            <Button>Change password</Button>
          </form>
        )}
      </section>
      <section className="panel stack">
        <h3>Sessions</h3>
        {sessions.isError && (
          <RetryPanel label="Sessions" queries={[sessions]} />
        )}
        {sessions.data?.sessions.map((s: any) => (
          <div key={s.id} className="stack">
            <small>
              {s.agent} · Expires {ist(s.expires, true)} IST
            </small>
            {sessions.data.current === s.id ? (
              "Current device"
            ) : (
              <Button
                onClick={() =>
                  action(
                    "/auth/sessions/" + s.id,
                    {},
                    "Session revoked",
                    "DELETE",
                  )
                }
              >
                Revoke
              </Button>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
function Challenges({ leaderboard }: { leaderboard: boolean }) {
  const contests = useData("/challenges"),
    [selected, set] = useState(""),
    nav = useNavigate();
  const id = selected || contests.data?.[0]?.id;
  const scores = useData("/challenges/" + id + "/leaderboard", !!id);
  if (contests.isError || scores.isError)
    return <RetryPanel label="Challenges" queries={[scores, contests]} />;
  return (
    <>
      <p className="muted">
        Opt in with a verified account. Your display name and performance will
        appear on the leaderboard. One attempt per account, ₹10 lakh per
        participant and no prizes. Times in IST.
      </p>
      <div className={"contests" + (leaderboard ? " ranked" : "")}>
        <section className="panel stack">
          <h3>Trading challenges</h3>
          <Table
            head={["Challenge", "Start", "Finish", "Participation"]}
            rows={
              contests.data?.map((c: any) => [
                <button className="up" onClick={() => set(c.id)}>
                  {c.name}
                </button>,
                ist(c.start, true),
                ist(c.end, true),
                c.run ? (
                  <button
                    onClick={() => {
                      chooseRun(c.run);
                      nav(pathFor("Trading Terminal"));
                    }}
                  >
                    Open
                  </button>
                ) : Date.now() < Date.parse(c.start) ? (
                  <Button
                    onClick={() =>
                      action("/challenges/" + c.id + "/join", {}, "Joined")
                    }
                  >
                    Join & publish rank
                  </Button>
                ) : (
                  "Registration closed"
                ),
              ]) || []
            }
          />
        </section>
        <section className="panel stack">
          <div className="row between">
            <h3>
              Leaderboard · {contests.data?.find((c: any) => c.id === id)?.name}
            </h3>
            <Button disabled={!id} onClick={() => scores.refetch()}>
              Refresh
            </Button>
          </div>
          <Table
            head={[
              "Rank",
              "Display name",
              "Portfolio",
              "Return",
              "Win rate",
              "Drawdown",
              "Trades",
            ]}
            rows={
              scores.data?.map((s: any, i: number) => [
                i + 1,
                s.name,
                money(s.equity),
                percent(s.returnPct),
                percent(s.winRate),
                percent(-s.drawdown),
                s.trades,
              ]) || []
            }
          />
        </section>
      </div>
    </>
  );
}
function Pages({
  offset,
  move,
  count,
}: {
  offset: number;
  move: (v: number) => void;
  count: number;
}) {
  if (!offset && count < 100) return null;
  return (
    <div className="row">
      <Button disabled={!offset} onClick={() => move(offset - 100)}>
        Previous
      </Button>
      <span>Page {1 + offset / 100}</span>
      <Button disabled={count < 100} onClick={() => move(offset + 100)}>
        Next
      </Button>
    </div>
  );
}
function Admin() {
  const [offset, move] = useState(0);
  const dashboard = useData("/admin/dashboard"),
    info = dashboard.data,
    users = useData("/admin/users?offset=" + offset),
    logs = useData("/admin/audit-logs"),
    scenarios = useData("/scenarios"),
    challenges = useData("/challenges");
  const { stocks } = useDesk(),
    [symbol, set] = useState("NILA"),
    stock = stocks.find((s: any) => s.symbol === symbol);
  const queries = [dashboard, users, logs, scenarios, challenges];
  if (queries.some((q) => q.isError))
    return <RetryPanel label="Administration" queries={queries} />;
  if (!info) return <Skeleton />;
  return (
    <>
      <Metrics
        items={{
          Registered: info.users,
          Active: info.active,
          Orders: info.orders,
          Fills: info.trades,
          "Active simulations": info.runs,
          "Market worker": info.engine,
          "Unsent updates": info.backlog,
        }}
      />
      <section className="panel stack">
        <h3>Users</h3>
        <Pages offset={offset} move={move} count={users.data?.length ?? 0} />
        <Table
          head={["Email", "Role", "Access"]}
          rows={
            users.data?.map((u: any) => [
              u.email,
              u.role,
              <button
                onClick={() =>
                  action(
                    "/admin/users/" + u.id + "/status",
                    { suspended: !u.suspended },
                    "Updated",
                    "PATCH",
                  )
                }
              >
                {u.suspended ? "Restore" : "Suspend"}
              </button>,
            ]) || []
          }
        />
      </section>
      <section className="panel stack">
        <Stock value={symbol} onChange={set} />
        <Button
          onClick={() =>
            action(
              "/admin/stocks/" + stock.id,
              { active: !stock.active },
              "Updated",
              "PATCH",
            )
          }
        >
          {stock.active ? "Disable" : "Enable"} {symbol}
        </Button>
      </section>
      <div className="equal">
        {["scenarios", "market-events", "challenges"].map((path, i) => (
          <form
            className="panel stack"
            key={path}
            onSubmit={(e) => {
              e.preventDefault();
              const data = Object.fromEntries(
                new FormData(e.currentTarget),
              ) as any;
              for (const k of [
                "noise",
                "drift",
                "minute",
                "impact",
                "delay",
                "duration",
              ])
                if (k in data) data[k] = +data[k];
              if (i === 1) {
                const k = data.scope;
                data[k] = stock[k === "stockId" ? "id" : "sectorId"];
                delete data.scope;
              }
              action("/admin/" + path, data, "Created");
            }}
          >
            <h3>Create {["scenario", "market event", "challenge"][i]}</h3>
            <Field label="Name">
              <input required name={i === 1 ? "title" : "name"} />
            </Field>
            {[
              ["drift", "noise"],
              ["minute", "impact"],
              ["delay", "duration"],
            ][i].map((n, j) => (
              <Field
                key={n}
                label={n + ["", " (minute index / % impact)", " (minutes)"][i]}
              >
                <input
                  required
                  defaultValue={
                    [
                      [0, 1],
                      [120, 3],
                      [15, 32],
                    ][i][j]
                  }
                  name={n}
                  type="number"
                  step="any"
                />
              </Field>
            ))}
            {i === 1 && (
              <select aria-label="Event scope" name="scope">
                <option value="stockId">{symbol}</option>
                <option value="sectorId">{stock.sector}</option>
              </select>
            )}
            {i === 2 && (
              <select aria-label="Challenge scenario" name="scenarioId">
                {scenarios.data?.map((s: any) => (
                  <option value={s.id} key={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
            <Button>Create</Button>
          </form>
        ))}
        <section className="panel stack">
          <h3>Challenges</h3>
          {challenges.data?.map((c: any) => (
            <button
              key={c.id}
              onClick={() =>
                confirm("Close challenge?") &&
                action("/admin/challenges/" + c.id, {}, "Closed", "PATCH")
              }
            >
              Close {c.name}
            </button>
          ))}
        </section>
      </div>
      {[
        ["Audit history", logs.data],
        ["Requests", info.requests],
        ["Application errors", info.errors],
        ["Events", info.events],
      ].map(([n, rows]) => (
        <details className="panel" key={n}>
          <summary>{n}</summary>
          <pre className="overflow-auto max-h-80">
            {JSON.stringify(rows, null, 2)}
          </pre>
        </details>
      ))}
    </>
  );
}
export function Community({ page }: { page: string }) {
  const { rates } = useDesk();
  if (page === "Help")
    return (
      <div className="equal help-guide">
        <section className="panel stack">
          <h3>Simulation rules</h3>
          <p>
            Fictional stocks only. Buy delivery shares to hold overnight. Sell
            only what you own. Limits reserve cash or shares. Stops fill at the
            next eligible quote, including price gaps. Orders receive full
            fills.
          </p>
          <p>
            Start or reset a session in Market Replay. The educational clock
            runs independently of real markets. Pre-market 09:00, trading 09:15,
            intraday closeout 15:20 and close 15:30 IST. Pause and step through
            candles in the terminal.
          </p>
        </section>
        <section className="panel stack">
          <h3>Illustrative fee assumptions</h3>
          {feeNames.map((n, i) => (
            <p className="row between" key={n}>
              {n} <strong className="mono">{rates[i] / 100}%</strong>
            </p>
          ))}
          <p>These are fictional charges. All results are educational.</p>
          <a className="up" href="https://www.tradingview.com/">
            TradingView Lightweight Charts™ © 2026 TradingView, Inc.
          </a>
          <a href="/charts-license.txt">Apache 2.0 license</a>
        </section>
      </div>
    );
  return page === "Notifications" ? (
    <Notices />
  ) : page === "Settings" ? (
    <Settings />
  ) : page === "Admin Panel" ? (
    <Admin />
  ) : (
    <Challenges leaderboard={page === "Leaderboard"} />
  );
}
