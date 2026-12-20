import { crc32 } from "node:zlib";
import { Router } from "express";
import { z } from "zod";
import { db, check, id, json } from "../config";
import { owned } from "../services/market";
import {
  backtest,
  stats,
  strategy,
} from "../../../../packages/engine/backtesting";
import { symbol, ist, name, capital } from "../../../../packages/shared";
export const research = Router();
research.get("/datasets", async (_req, res) =>
  res.json(
    await db.dataset.findMany({
      where: { complete: true },
      orderBy: { name: "asc" },
      select: { id: true, scenarioId: true, name: true, kind: true },
    }),
  ),
);
async function validateExperiment(v: z.infer<typeof strategy>) {
  const dataset = await db.dataset.findFirst({
    where: { id: v.datasetId, kind: "HISTORY", complete: true },
  });
  check(dataset, "Select a completed research dataset");
  const stock = await db.stock.findUnique({ where: { symbol: v.symbol } });
  check(stock, "Invalid stock");
  return { dataset, stock };
}
const preset = z.object({ name, config: strategy });
research.get("/strategies", async (req, res) =>
  res.json(
    await db.strategy.findMany({
      where: { userId: req.uid },
      orderBy: { name: "asc" },
    }),
  ),
);
research.post("/strategies", async (req, res) => {
  const data = preset.parse(req.body);
  await validateExperiment(data.config);
  res
    .status(201)
    .json(await db.strategy.create({ data: { ...data, userId: req.uid } }));
});
research.patch("/strategies/:id", async (req, res) => {
  const data = preset.parse(req.body);
  await validateExperiment(data.config);
  const result = await db.strategy.updateMany({
    where: { id: id.parse(req.params.id), userId: req.uid },
    data,
  });
  check(result.count, "Strategy not found", 404);
  res.json(result);
});
research.delete("/strategies/:id", async (req, res) => {
  const result = await db.strategy.deleteMany({
    where: { id: id.parse(req.params.id), userId: req.uid },
  });
  check(result.count, "Strategy not found", 404);
  res.json(result);
});
research.post("/backtests", async (req, res) => {
  const v = strategy.parse(req.body);
  const { dataset, stock } = await validateExperiment(v);
  const rows = await db.candle.findMany({
    where: { stockId: stock.id, datasetId: dataset.id },
    orderBy: { minute: "asc" },
  });
  check(rows.length === 375, "Incomplete dataset");
  const result = backtest(json(rows), v);
  res.status(201).json(
    await db.backtest.create({
      data: {
        stockId: stock.id,
        datasetId: dataset.id,
        userId: req.uid,
        config: v,
        result: json(result),
      },
    }),
  );
});
research.get("/backtests", async (req, res) => {
  const list = await db.backtest.findMany({
    where: { userId: req.uid },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  res.json(
    list.map((b) => {
      const r = b.result as any;
      return {
        id: b.id,
        config: b.config,
        createdAt: b.createdAt,
        returnPct: r.returnPct,
        maxDrawdown: r.maxDrawdown,
        benchmark: r.benchmark,
        winRate: r.winRate,
        charges: r.charges,
        closed: r.closed,
      };
    }),
  );
});
research.get("/backtests/:id", async (req, res) => {
  const b = await db.backtest.findFirst({
    where: { userId: req.uid, id: id.parse(req.params.id) },
  });
  check(b, "Not found", 404);
  res.json(b);
});
const notes = z
  .record(
    z.string().regex(/^[a-zA-Z]{2,32}$/),
    z.union([z.string().max(3000), z.number().finite()]),
  )
  .refine((v) => Object.keys(v).length <= 30)
  .superRefine((v, ctx) => {
    for (const k of [
      "rating",
      "quantity",
      "entryPrice",
      "exitPrice",
      "target",
      "stop",
      "profit",
    ]) {
      if (v[k] === undefined || v[k] === "") continue;
      const n = Number(v[k]);
      if (
        !Number.isFinite(n) ||
        Math.abs(n) > 1e12 ||
        (k !== "profit" && n <= 0) ||
        (k === "rating" && (!Number.isInteger(n) || n > 5)) ||
        (k === "quantity" && !Number.isInteger(n))
      )
        ctx.addIssue({ code: "custom", path: [k], message: "Invalid " + k });
    }
    for (const k of [
      "stock",
      "strategy",
      "entryTime",
      "exitTime",
      "notes",
      "before",
      "after",
      "mistakes",
    ])
      if (v[k] !== undefined && typeof v[k] !== "string")
        ctx.addIssue({ code: "custom", path: [k], message: "Text required" });
  });
const entry = z.object({
  runId: id,
  details: notes,
  image: z.string().max(900000).optional(),
});
function attachment(s?: string) {
  if (!s) return undefined;
  const b = Buffer.from(s, "base64");
  check(
    b.length > 40 &&
      b.length <= 650000 &&
      b.toString("base64") === s &&
      b.readUInt32BE(8) === 13 &&
      b.subarray(12, 16).toString() === "IHDR" &&
      b.readUInt32BE(16) > 0 &&
      b.readUInt32BE(20) > 0 &&
      b.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" &&
      b.readUInt32BE(16) <= 4096 &&
      b.readUInt32BE(20) <= 4096 &&
      b.subarray(-8).toString("hex") === "49454e44ae426082",
    "Upload a PNG up to 650 KB and 4096 pixels",
  );
  // Validate the chunk boundaries and checksums before persisting the image.
  let offset = 8,
    hasPixels = false,
    ended = false;
  while (offset + 12 <= b.length) {
    const length = b.readUInt32BE(offset),
      end = offset + 8 + length;
    check(
      end + 4 <= b.length &&
        crc32(b.subarray(offset + 4, end)) === b.readUInt32BE(end),
      "Corrupt PNG chunk",
    );
    const type = b.subarray(offset + 4, offset + 8).toString("ascii");
    check(type !== "IHDR" || offset === 8, "Unexpected PNG header");
    if (type === "IDAT" && length > 0) hasPixels = true;
    offset = end + 4;
    if (type === "IEND") {
      ended = length === 0 && offset === b.length;
      break;
    }
  }
  check(hasPixels && ended, "Incomplete PNG");
  return b;
}
research.get("/journal", async (req, res) => {
  const rows = await db.journal.findMany({
    where: { userId: req.uid, runId: id.parse(req.query.run) },
    orderBy: { createdAt: "desc" },
    omit: { image: true },
    take: 500,
  });
  res.json(rows);
});
research.get("/journal/:id", async (req, res) => {
  const row = await db.journal.findFirst({
    where: { userId: req.uid, id: id.parse(req.params.id) },
  });
  check(row, "No entry", 404);
  res.json({
    ...row,
    image: row.image ? Buffer.from(row.image).toString("base64") : null,
  });
});
research.post("/journal", async (req, res) => {
  const v = entry.parse(req.body);
  await owned(db, req.uid, v.runId);
  res.status(201).json(
    await db.journal.create({
      data: {
        userId: req.uid,
        runId: v.runId,
        details: v.details,
        image: attachment(v.image),
      },
      omit: { image: true },
    }),
  );
});
research.patch("/journal/:id", async (req, res) => {
  const v = entry.parse(req.body);
  const updated = await db.journal.updateMany({
    where: { userId: req.uid, id: id.parse(req.params.id), runId: v.runId },
    data: { details: v.details, image: attachment(v.image) },
  });
  check(updated.count, "No entry", 404);
  res.json(updated);
});
research.delete("/journal/:id", async (req, res) => {
  const deleted = await db.journal.deleteMany({
    where: { userId: req.uid, id: id.parse(req.params.id) },
  });
  check(deleted.count, "No entry", 404);
  res.json(deleted);
});
research.get(
  ["/runs/:id/analytics", "/runs/:id/analytics/:view"],
  async (req, res) => {
    const r = await owned(db, req.uid, id.parse(req.params.id)),
      where = { runId: r.id };
    const trades = await db.trade.findMany({
      where,
      orderBy: { createdAt: "asc" },
      include: {
        stock: { include: { sector: true } },
        journal: { select: { details: true } },
      },
    });
    const history = await db.snapshot.findMany({
      where,
      orderBy: { time: "asc" },
      select: { time: true, equity: true },
    });
    const closed = trades.filter((t) => t.side === "SELL");
    function group(fn: (t: (typeof trades)[number]) => string, all = false) {
      return Object.entries(Object.groupBy(all ? trades : closed, fn))
        .map(([name, rows]) => ({
          name,
          count: rows!.length,
          value: rows!.reduce((s, t) => s + Number(t.profit), 0),
        }))
        .sort((a, b) => b.value - a.value);
    }
    const daily = group((t) => t.time.toISOString().slice(0, 10), true).sort(
      (a, b) => a.name.localeCompare(b.name),
    );
    const monthly = group((t) => t.time.toISOString().slice(0, 7), true);
    const metrics = stats(
      json(history),
      closed.map((t) => Number(t.profit)),
      capital,
    );
    // Planned loss uses the stop recorded on each buy. Missing plans stay separate.
    const plans = Object.groupBy(
      trades.filter((t) => t.side === "BUY"),
      (t) => {
        const stop = Number((t.journal?.details as any)?.stop) * 100;
        if (!(stop > 0 && stop < Number(t.price))) return "No stop";
        const pct = (100 * (Number(t.price) - stop) * t.qty) / capital;
        return pct < 1 ? "<1%" : pct < 3 ? "1–3%" : "3%+";
      },
    );
    const views = { pnl: daily, drawdown: metrics.curve, calendar: daily };
    const view = req.params.view
      ? z.enum(["pnl", "calendar", "drawdown"]).parse(req.params.view)
      : null;
    res.json(
      view
        ? views[view]
        : {
            ...metrics,
            daily,
            monthly,
            total: trades.length,
            stocks: group((t) => t.stock.symbol),
            sectors: group((t) => t.stock.sector.name),
            strategies: group((t) =>
              String((t.journal?.details as any)?.strategy || "Untagged"),
            ),
            hours: group((t) => ist(t.time).slice(0, 2) + ":00"),
            risk: Object.entries(plans).map(([name, items]) => ({
              name,
              value: items!.length,
            })),
          },
    );
  },
);
research.get("/notifications/unread-count", async (req, res) =>
  res.json({
    count: await db.notification.count({
      where: { userId: req.uid, read: false },
    }),
  }),
);
research.get("/notifications", async (req, res) =>
  res.json(
    await db.notification.findMany({
      where: { userId: req.uid },
      skip: z.coerce
        .number()
        .int()
        .min(0)
        .max(10000000)
        .parse(req.query.offset ?? 0),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 100,
    }),
  ),
);
research.patch("/notifications/:id/read", async (req, res) =>
  res.json(
    await db.notification.updateMany({
      where: {
        userId: req.uid,
        ...(req.params.id === "all" ? {} : { id: id.parse(req.params.id) }),
      },
      data: { read: true },
    }),
  ),
);
research.delete("/notifications/:id", async (req, res) =>
  res.json(
    await db.notification.deleteMany({
      where: { userId: req.uid, id: id.parse(req.params.id) },
    }),
  ),
);
research.post("/alerts", async (req, res) => {
  const v = z
    .object({
      runId: id,
      symbol,
      type: z.enum(["ABOVE", "BELOW", "MOVE", "DRAWDOWN"]),
      level: z.int().min(1).max(1e10),
    })
    .parse(req.body);
  await owned(db, req.uid, v.runId);
  const s = await db.stock.findUnique({ where: { symbol: v.symbol } });
  check(s, "Invalid stock");
  res.json(
    await db.alert.create({
      data: {
        runId: v.runId,
        level: v.level,
        type: v.type,
        stockId: v.type === "DRAWDOWN" ? null : s.id,
      },
    }),
  );
});
research.get("/alerts", async (req, res) =>
  res.json(
    await db.alert.findMany({
      where: { run: { userId: req.uid }, runId: id.parse(req.query.run) },
      include: { stock: true },
    }),
  ),
);
research.delete("/alerts/:id", async (req, res) =>
  res.json(
    await db.alert.deleteMany({
      where: { id: id.parse(req.params.id), run: { userId: req.uid } },
    }),
  ),
);
