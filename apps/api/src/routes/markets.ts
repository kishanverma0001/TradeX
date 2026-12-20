import { Router } from "express";
import { z } from "zod";
import { db, id, check } from "../config";
import { bars, owned, expose, snapshot } from "../services/market";
import { advance } from "../services/live";
import { createRun } from "../services/accounts";
import { intervals, symbol } from "../../../../packages/shared";
import { aggregate } from "../../../../packages/engine/simulation";
export const markets = Router();
markets.get("/runs", async (req, res) =>
  res.json(
    (
      await db.run.findMany({
        where: { userId: req.uid },
        include: { snapshots: { orderBy: { time: "desc" }, take: 1 } },
        orderBy: { createdAt: "asc" },
      })
    ).map((r) => ({ ...expose(r), wallet: r.snapshots[0]?.equity })),
  ),
);
markets.get("/scenarios", async (_req, res) =>
  res.json(await db.scenario.findMany()),
);
markets.post("/runs", async (req, res) => {
  const v = z
    .object({
      scenarioId: id,
      datasetId: id.optional(),
      pre: z.boolean().optional(),
    })
    .parse(req.body);
  const scenario = await db.scenario.findUnique({
    where: { id: v.scenarioId },
  });
  check(scenario, "Unknown scenario");
  const dataset = v.datasetId
    ? await db.dataset.findFirst({
        where: {
          id: v.datasetId,
          scenarioId: v.scenarioId,
          kind: "REPLAY",
          complete: true,
        },
      })
    : undefined;
  check(!v.datasetId || dataset, "Invalid replay");
  const run = await db.$transaction((tx) =>
    createRun(
      tx,
      req.uid,
      dataset ? "Replay · " + dataset.name : "Practice · " + scenario.name,
      v.scenarioId,
      {
        dataset: dataset || undefined,
        minute: dataset ? 0 : v.pre ? -15 : 0,
        playing: !dataset,
      },
    ),
  );
  res.status(201).json(expose(run));
});
markets.get("/runs/:id", async (req, res) =>
  res.json(expose(await owned(db, req.uid, id.parse(req.params.id)))),
);
markets.post("/runs/:id/control", async (req, res) => {
  const v = z
    .object({
      action: z.enum(["play", "pause", "step", "speed", "nextDay"]),
      speed: z.union([z.literal(1), z.literal(5), z.literal(15)]).default(1),
    })
    .parse(req.body);
  await advance(req.uid, id.parse(req.params.id), v.action, v.speed);
  res.json({ ok: true });
});
markets.get("/runs/:id/candles", async (req, res) => {
  const r = await owned(db, req.uid, id.parse(req.params.id)),
    s = await db.stock.findUnique({
      where: { symbol: symbol.parse(req.query.symbol) },
    }),
    interval = Number(req.query.interval || 1);
  check(s && intervals.includes(interval), "Invalid symbol or interval");
  res.json(aggregate(await bars(db, r, s.id), interval));
});
markets.get(
  ["/runs/:id/:resource", "/stocks", "/stocks/:symbol", "/markets/:resource"],
  async (req, res, next) => {
    const resource = req.params.resource as string;
    if (
      resource &&
      ![
        "snapshot",
        "portfolio",
        "holdings",
        "positions",
        "trades",
        "wallet",
        "transactions",
        "performance",
        "orders",
        "overview",
        "indices",
        "gainers",
        "losers",
        "sectors",
      ].includes(resource)
    )
      return next();
    const runId = req.params.id || req.query.run;
    const r = runId
      ? await owned(db, req.uid, id.parse(runId))
      : await db.run.findFirstOrThrow({
          where: { userId: req.uid },
          orderBy: { createdAt: "asc" },
        });
    if (["orders", "trades", "transactions"].includes(resource)) {
      const skip = z.coerce
        .number()
        .int()
        .min(0)
        .max(10000000)
        .parse(req.query.offset ?? 0);
      const take = z.coerce
        .number()
        .int()
        .min(1)
        .max(500)
        .parse(req.query.limit ?? 100);
      const paging = {
        take,
        skip,
        orderBy: [{ createdAt: "desc" as const }, { id: "desc" as const }],
      };
      const where = { runId: r.id };
      if (resource === "transactions")
        return res.json(
          await db.ledger.findMany({ where: { wallet: where }, ...paging }),
        );
      const include = { stock: { select: { symbol: true } } };
      return res.json(
        resource === "orders"
          ? await db.order.findMany({ where, include, ...paging })
          : await db.trade.findMany({ where, include, ...paging }),
      );
    }
    const d = await db.$transaction(async (tx) =>
      snapshot(tx, await owned(tx, req.uid, r.id, true)),
    );
    if (req.path.startsWith("/stocks")) {
      const key = req.params.symbol;
      if (!key || key === "search") {
        const q = z
          .string()
          .max(80)
          .parse(req.query.q ?? "");
        return res.json(
          d.stocks.filter((s) =>
            (s.symbol + s.name).toLowerCase().includes(q.toLowerCase()),
          ),
        );
      }
      const s = d.stocks.find((q) => q.symbol === key);
      check(s, "Unknown stock", 404);
      return res.json(s);
    }
    const values: Record<string, unknown> = {
      indices: d.indices,
      sectors: d.sectors,
      gainers: d.stocks.filter((s) => s.pct > 0).sort((a, b) => b.pct - a.pct),
      losers: d.stocks.filter((s) => s.pct < 0).sort((a, b) => a.pct - b.pct),
      positions: d.holdings.filter((h) => h.product === "INTRADAY"),
      holdings: d.holdings.filter((h) => h.product === "DELIVERY"),
      transactions: d.ledger,
      performance: d.history,
      wallet: d.wallet,
      trades: d.trades,
      orders: d.orders,
    };
    res.json(values[resource] ?? d);
  },
);
