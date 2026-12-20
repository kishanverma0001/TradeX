import {
  useRef,
  useEffect,
  type ReactNode,
  type ButtonHTMLAttributes,
} from "react";
import { useToast } from "../services/api";
import {
  X,
  Inbox,
  LineChart,
  ListOrdered,
  WalletCards,
  CandlestickChart,
  BookOpen,
  Search,
} from "lucide-react";
export function Instrument({ symbol }: { symbol: string }) {
  const palette = ["sky", "violet", "amber", "aqua", "rose", "mint"];
  const seed = Array.from(symbol).reduce((n, c) => n + c.charCodeAt(0), 0);
  return (
    <span
      aria-hidden="true"
      className={"instrument " + palette[seed % palette.length]}
    >
      {symbol.slice(0, 2)}
    </span>
  );
}
type QueryState = { isError: boolean; refetch: () => Promise<unknown> };
export function RetryPanel({
  queries,
  label,
}: {
  queries: QueryState[];
  label: string;
}) {
  return (
    <section className="panel row between" role="alert">
      <span>{label} could not be loaded.</span>
      <Button
        onClick={() =>
          Promise.all(queries.filter((q) => q.isError).map((q) => q.refetch()))
        }
      >
        Retry
      </Button>
    </section>
  );
}
export function Empty({
  title,
  hint,
  kind = "table",
}: {
  title: string;
  hint?: string;
  kind?: string;
}) {
  const Icon =
    (
      {
        portfolio: WalletCards,
        trade: CandlestickChart,
        chart: LineChart,
        order: ListOrdered,
        journal: BookOpen,
        search: Search,
      } as Record<string, typeof Inbox>
    )[kind] || Inbox;
  return (
    <div className="zero" role="status">
      <Icon size={22} strokeWidth={1.6} />
      <strong>{title}</strong>
      {hint && <small>{hint}</small>}
    </div>
  );
}
export function Skeleton({ workspace = false }: { workspace?: boolean }) {
  const block = (
    <div className="skeleton" aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
      <i />
    </div>
  );
  return (
    <div
      role="status"
      aria-label={workspace ? "Loading workspace" : "Loading"}
      className={workspace ? "loading-workspace" : "loading-block"}
    >
      {workspace && (
        <div className="loading-rail">
          {block}
          {block}
        </div>
      )}
      <div>
        {block}
        {workspace && (
          <div className="loading-pair">
            {block}
            {block}
          </div>
        )}
      </div>
    </div>
  );
}
const tone = (v: ReactNode, label: string) => {
  if (typeof v !== "string") return "";
  if (
    [
      "FILLED",
      "BUY",
      "OPEN",
      "CANCELLED",
      "EXPIRED",
      "REJECTED",
      "SELL",
      "DELIVERY",
      "INTRADAY",
    ].includes(v)
  )
    return "state " + v.toLowerCase();
  if (
    /P&L|Return|Realised|Change|Drawdown|Profit|Debit|Credit/.test(label) &&
    /[₹%]/.test(v)
  ) {
    const n = Number(v.replace(/[,₹%]/g, ""));
    if (label === "Debit" && n > 0) return "down";
    return n < 0 ? "down" : n > 0 ? "up" : "";
  }
  return "";
};
export function Button({
  children,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button className={"btn " + className} {...props}>
      {children}
    </button>
  );
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="field">
      {label}
      {children}
    </label>
  );
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const { message, bad } = useToast();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={close}>
      <div className="stack">
        <div className="row between">
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X size={20} />
          </button>
        </div>
        {children}
        {bad && message && (
          <p role="alert" className="down">
            {message}
          </p>
        )}
      </div>
    </dialog>
  );
}
export function Tabs({
  items,
  value,
  onSelect,
}: {
  items: string[];
  value: string;
  onSelect: (v: string) => void;
}) {
  return (
    <div className="tabs">
      {items.map((i) => (
        <button key={i} aria-pressed={i === value} onClick={() => onSelect(i)}>
          {i}
        </button>
      ))}
    </div>
  );
}
export function Table({
  head,
  rows,
  empty,
}: {
  head: string[];
  rows: ReactNode[][];
  empty?: string;
}) {
  const [kind, title, hint] = head.includes("Status")
    ? [
        "order",
        "No matching orders",
        "Your paper orders and their status will appear here.",
      ]
    : head.includes("Free shares")
      ? [
          "portfolio",
          "No matching holdings",
          "Check your filters or open a position in the terminal.",
        ]
      : head.includes("Trade ID") || head.includes("Realised")
        ? ["trade", "No trades yet", "Completed fills will appear here."]
        : head.includes("Notes")
          ? [
              "journal",
              "No journal entries",
              "Add a note or adjust your filters.",
            ]
          : head.includes("Dataset")
            ? [
                "chart",
                "No backtests yet",
                "Run a strategy to compare its results here.",
              ]
            : head.includes("Rank")
              ? [
                  "order",
                  "No participants yet",
                  "Choose a challenge to view its leaderboard.",
                ]
              : head.includes("Trend")
                ? [
                    "search",
                    "No matching instruments",
                    "Try another symbol, company or sector.",
                  ]
                : ["table", "No activity in this session.", ""];
  if (!rows.length)
    return (
      <Empty
        kind={kind}
        title={empty || title}
        hint={empty ? undefined : hint}
      />
    );
  const align = (h: string) =>
    [
      "Company",
      "Sector",
      "Description",
      "Notes",
      "Strategy",
      "Dataset",
      "Display name",
      "Session",
      "Recording",
      "Email",
      "Challenge",
    ].includes(h)
      ? "textual"
      : "";
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {head.map((h) => (
              <th className={align(h)} scope="col" key={h}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td className={align(head[j])} key={j}>
                  {tone(v, head[j]) ? (
                    <span className={tone(v, head[j])}>{v}</span>
                  ) : (
                    v
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
