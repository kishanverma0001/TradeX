import { useState } from "react";
import {
  RetryPanel,
  Skeleton,
  Button,
  Field,
  Modal,
  Table,
} from "../components/ui";
import { useDesk } from "../stores/desk";
import { api, action, useData, toast } from "../services/api";
import { Plot } from "../components/Plot";
import { money, percent } from "../../../../packages/shared";
import { Performance } from "./Research";
import { Metrics } from "./Portfolio";
function Calendar({ days }: { days: any[] }) {
  const [month, set] = useState(days.at(-1)?.name.slice(0, 7) || "2026-01");
  const first = new Date(month + "-01T00:00:00Z"),
    last = new Date(
      Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
    ).getUTCDate();
  const cells = Array.from({ length: first.getUTCDay() + last }, (_, i) => {
    const day = i - first.getUTCDay() + 1;
    return day < 1
      ? null
      : {
          day,
          ...days.find(
            (d) => d.name === month + "-" + String(day).padStart(2, "0"),
          ),
        };
  });
  const sum = (c: any[]) => money(c.reduce((a, x) => a + (x?.value || 0), 0));
  return (
    <section className="panel stack">
      <div className="row between">
        <h3>Trading calendar</h3>
        <input
          aria-label="Calendar month"
          type="month"
          className="control"
          value={month}
          onChange={(e) => e.target.value && set(e.target.value)}
        />
        <strong>{sum(cells)}</strong>
      </div>
      <div className="calendar">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((n) => (
          <small key={n}>{n}</small>
        ))}
        {cells.map((c, i) => (
          <div
            key={i}
            className={!c?.value ? "muted" : c.value > 0 ? "up" : "down"}
          >
            {c?.day}
            {c?.count && (
              <p>
                {money(c.value)}
                <br />
                {c.count} fills
              </p>
            )}
          </div>
        ))}
      </div>
      <div className="row">
        {Array.from({ length: Math.ceil(cells.length / 7) }, (_, i) => (
          <small key={i}>
            Week {i + 1} · {sum(cells.slice(i * 7, i * 7 + 7))}
          </small>
        ))}
      </div>
    </section>
  );
}
const fields = {
  tradeId: "Trade ID",
  stock: "Stock",
  entryPrice: "Entry price",
  exitPrice: "Exit price",
  quantity: "Quantity",
  entryTime: "Entry time",
  exitTime: "Exit time",
  strategy: "Strategy",
  entryReason: "Entry reason",
  exitReason: "Exit reason",
  stop: "Stop-loss",
  target: "Target",
  reward: "Risk / reward",
  profit: "P&L (₹)",
  before: "Emotion before",
  after: "Emotion after",
  mistakes: "Mistake category",
  lessons: "Lessons learned",
  notes: "Notes",
  rating: "Rating (1–5)",
};
function Entries() {
  const { run } = useDesk();
  const rows = useData("/journal?run=" + run.id);
  const [edit, set] = useState<any>(),
    [q, search] = useState(""),
    [filter, by] = useState(""),
    [date, on] = useState(""),
    [criteria, select] = useState<Record<string, string>>({});
  if (rows.isError)
    return <RetryPanel queries={[rows]} label="Journal entries" />;
  async function save() {
    const v = await action(
      "/journal" + (edit.id ? "/" + edit.id : ""),
      { runId: run.id, details: edit.details, image: edit.image || undefined },
      "Entry saved",
      edit.id ? "PATCH" : "POST",
    );
    if (v) set(null);
  }
  return (
    <section className="panel stack">
      <div className="row between">
        <Button className="primary" onClick={() => set({ details: {} })}>
          New entry
        </Button>
        <input
          className="control"
          aria-label="Filter by date"
          type="date"
          value={date}
          onChange={(e) => on(e.target.value)}
        />
        <input
          className="control"
          placeholder="Stock, strategy, emotion, mistake"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Profitability"
          value={filter}
          onChange={(e) => by(e.target.value)}
        >
          <option value="">All outcomes</option>
          <option>Profitable</option>
          <option>Losing</option>
        </select>
      </div>
      <div className="inputs">
        {Object.entries({
          stock: "Stock",
          strategy: "Strategy",
          before: "Emotion before",
          after: "Emotion after",
          mistakes: "Mistake category",
        }).map(([key, label]) => (
          <Field label={"Filter by " + label.toLowerCase()} key={key}>
            <select
              value={criteria[key] || ""}
              onChange={(e) => select({ ...criteria, [key]: e.target.value })}
            >
              <option value="">All</option>
              {[
                ...new Set<string>(
                  (rows.data ?? [])
                    .map((j: any) => String(j.details[key] ?? ""))
                    .filter(Boolean),
                ),
              ]
                .sort()
                .map((x) => (
                  <option key={x}>{x}</option>
                ))}
            </select>
          </Field>
        ))}
        <Button
          onClick={() => {
            select({});
            search("");
            on("");
            by("");
          }}
        >
          Clear filters
        </Button>
      </div>
      <Table
        empty="No matching entries. Record a trade or add a note."
        head={["Stock", "Strategy", "Notes", "P&L", "Action"]}
        rows={(rows.data || [])
          .filter(
            (j: any) =>
              Object.entries(criteria).every(
                ([key, value]) => !value || String(j.details[key]) === value,
              ) &&
              JSON.stringify(j.details)
                .toLowerCase()
                .includes(q.toLowerCase()) &&
              (!date ||
                String(
                  j.details.exitTime || j.details.entryTime || j.createdAt,
                ).startsWith(date)) &&
              (!filter ||
                (filter === "Losing"
                  ? +j.details.profit < 0
                  : +j.details.profit > 0)),
          )
          .map((j: any) => [
            j.details.stock || "—",
            j.details.strategy || "—",
            String(j.details.notes ?? "").slice(0, 60),
            money((+j.details.profit || 0) * 100),
            <button
              className="up"
              onClick={async () => {
                try {
                  set(await api("/journal/" + j.id));
                } catch (error) {
                  toast((error as Error).message, true);
                  await rows.refetch();
                }
              }}
            >
              Edit entry
            </button>,
          ])}
      />
      {edit && (
        <Modal title="Journal entry" close={() => set(null)}>
          <div className="inputs">
            {Object.entries(fields).map(([k, label]) => (
              <Field key={k} label={label}>
                <input
                  type={
                    [
                      "quantity",
                      "rating",
                      "profit",
                      "entryPrice",
                      "exitPrice",
                      "stop",
                      "target",
                    ].includes(k)
                      ? "number"
                      : "text"
                  }
                  step={k === "rating" || k === "quantity" ? 1 : "any"}
                  min={k === "rating" || k === "quantity" ? 1 : undefined}
                  max={k === "rating" ? 5 : undefined}
                  value={
                    k === "tradeId" && edit.tradeId
                      ? edit.tradeId
                      : (edit.details[k] ?? "")
                  }
                  readOnly={k === "tradeId" && !!edit.tradeId}
                  onChange={(e) =>
                    set({
                      ...edit,
                      details: { ...edit.details, [k]: e.target.value },
                    })
                  }
                />
              </Field>
            ))}
          </div>
          <Field label="Screenshot · PNG up to 650 KB">
            <input
              type="file"
              accept="image/png"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                if (f.size > 650000 || f.type !== "image/png")
                  return toast("Choose a smaller PNG", true);
                const reader = new FileReader();
                reader.onload = () =>
                  set({ ...edit, image: String(reader.result).split(",")[1] });
                reader.readAsDataURL(f);
              }}
            />
          </Field>
          {edit.image && (
            <img
              alt="Journal attachment"
              src={"data:image/png;base64," + edit.image}
            />
          )}
          <Button className="primary" onClick={save}>
            Save entry
          </Button>
          {edit.id && (
            <Button
              onClick={async () => {
                if (
                  confirm("Delete this entry?") &&
                  (await action("/journal/" + edit.id, {}, "Deleted", "DELETE"))
                )
                  set(null);
              }}
            >
              Delete entry
            </Button>
          )}
        </Modal>
      )}
    </section>
  );
}
export function Journal({ page }: { page: string }) {
  const { base, wallet } = useDesk(),
    data = useData(base + "/analytics"),
    r = data.data;
  if (data.isError) return <RetryPanel queries={[data]} label="Analytics" />;
  if (!r) return <Skeleton />;
  if (page === "Trading Journal")
    return (
      <>
        <Entries />
        <Calendar days={r.daily} />
      </>
    );
  return (
    <>
      <Metrics
        items={{
          "All fills": r.total,
          Charges: money(wallet.charges),
          "Best stock": r.stocks[0]?.name || "—",
          "Worst stock": r.stocks.at(-1)?.name || "—",
          "Best strategy": r.strategies[0]?.name || "—",
          "Best hour (IST)": r.hours[0]?.name || "—",
        }}
      />
      <Performance r={r} />
      <div className="equal">
        {[
          ["Daily realised P&L", r.daily],
          ["Monthly performance", r.monthly],
          ["Strategy P&L", r.strategies],
          [
            "Profit vs loss",
            [
              { name: "Profit", value: r.avgWin * r.wins },
              { name: "Loss", value: -r.avgLoss * r.losses },
            ],
          ],
          ["Risk distribution · planned loss as % of starting capital", r.risk],
        ].map(([title, data], i) => (
          <section className="panel stack" key={title}>
            <h3>{title}</h3>
            <Plot data={data} counts={i === 4} type={i === 3 ? "pie" : "bar"} />
          </section>
        ))}
        <section className="panel stack">
          <h3>Sector P&L</h3>
          <div className="heat">
            {r.sectors.map((s: any) => (
              <div key={s.name} className={s.value >= 0 ? "up" : "down"}>
                {s.name} · {money(s.value)}
              </div>
            ))}
          </div>
          {!r.sectors.length && <p>No closed trades yet</p>}
        </section>
      </div>
      <Calendar days={r.daily} />
      <small>
        Risk distribution counts purchases by quantity times the difference
        between fill and journal stop. Purchases without a valid stop appear
        separately. Win rate is profitable exits divided by all exits. Drawdown
        is measured from each prior equity peak. Profit factor divides total
        profits by absolute losses. Expectancy is the mean realised result per
        sale. Reward / risk compares average win to average loss. Undefined
        ratios appear as —. {percent(0)} represents break-even.
      </small>
    </>
  );
}
