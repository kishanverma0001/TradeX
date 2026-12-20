import { Router } from "express";
import { z } from "zod";
import { randomInt } from "node:crypto";
import { db, env, check, id, json, type Tx } from "../config";
import { name, capital } from "../../../../packages/shared";
import { stats } from "../../../../packages/engine/backtesting";
import { closeContestRun } from "../services/live";
import { workerStatus } from "../sockets";
import { createRun } from "../services/accounts";
export const community = Router();
export async function upcomingContest() {
  const start = new Date((Math.floor(Date.now() / 3600000) + 1) * 3600000);
  const name = "Hourly practice · " + start.toISOString().slice(0, 13) + " UTC";
  if (await db.challenge.findUnique({ where: { name } })) return;
  const scenario = await db.scenario.findUnique({ where: { name: "Normal" } });
  if (scenario)
    await db.challenge.upsert({
      where: { name },
      update: {},
      create: {
        name,
        scenarioId: scenario.id,
        start,
        end: new Date(+start + 32 * 60000),
        seed: randomInt(1, 2 ** 30),
        rates: env.FEE_BPS,
      },
    });
}
community.get("/challenges", async (req, res) => {
  await upcomingContest();
  const rows = await db.challenge.findMany({
    where: { active: true },
    orderBy: { start: "desc" },
    take: 100,
    include: { runs: { where: { userId: req.uid }, select: { id: true } } },
  });
  res.json(
    rows.map(({ id, name, start, end, runs }) => ({
      id,
      name,
      start,
      end,
      run: runs[0]?.id,
    })),
  );
});
community.post("/challenges/:id/join", async (req, res) => {
  const u = await db.user.findUniqueOrThrow({ where: { id: req.uid } });
  check(
    u.verified && !u.guest,
    "Verify a registered account before joining",
    403,
  );
  const challengeId = id.parse(req.params.id);
  const r = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Challenge" WHERE id=${challengeId}::uuid FOR UPDATE`;
    const c = await tx.challenge.findUnique({ where: { id: challengeId } });
    check(c?.active && Date.now() < +c.start, "Registration closed");
    return createRun(tx, u.id, c.name, c.scenarioId, { challenge: c });
  });
  res.status(201).json({ id: r.id });
});
community.get("/challenges/:id/leaderboard", async (req, res) => {
  const rows = await db.run.findMany({
    where: { challengeId: id.parse(req.params.id), user: { suspended: false } },
    include: {
      user: { select: { profile: { select: { name: true } } } },
      snapshots: {
        orderBy: { time: "asc" },
        select: { time: true, equity: true },
      },
      trades: { select: { profit: true, side: true } },
    },
  });
  res.json(
    rows
      .map((r) => {
        const m = stats(
          json(r.snapshots),
          r.trades
            .filter((t) => t.side === "SELL")
            .map((t) => Number(t.profit)),
          capital,
        );
        const equity = Number(r.snapshots.at(-1)?.equity ?? capital);
        return {
          name: r.user.profile?.name.replace(/\S+@\S+/g, "Trader"),
          equity,
          returnPct: (equity / capital - 1) * 100,
          winRate: m.winRate,
          drawdown: m.maxDrawdown,
          trades: r.trades.length,
        };
      })
      .sort((a, b) => b.equity - a.equity),
  );
});
export const admin = Router();
admin.use((req, _res, next) => {
  check(req.admin, "Admin access required", 403);
  next();
});
const audit = (tx: Tx, userId: string, action: string, details: string) =>
  tx.audit.create({ data: { userId, action, details } });
const userSelect = {
  id: true,
  email: true,
  role: true,
  suspended: true,
  verified: true,
  createdAt: true,
};
admin.get("/users", async (req, res) =>
  res.json(
    await db.user.findMany({
      where: { guest: false },
      select: userSelect,
      take: 100,
      skip: z.coerce
        .number()
        .int()
        .min(0)
        .parse(req.query.offset || 0),
      orderBy: { createdAt: "desc" },
    }),
  ),
);
admin.get("/audit-logs", async (_req, res) =>
  res.json(
    await db.audit.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
  ),
);
export const diagnostics: { at: Date; code: string }[] = [],
  requests: { time: Date; path: string; status: number }[] = [];
admin.get("/dashboard", async (_req, res) => {
  const [users, active, orders, trades, backlog, events] = await Promise.all([
    db.user.count({ where: { guest: false } }),
    db.user.count({
      where: { sessions: { some: { expires: { gt: new Date() } } } },
    }),
    db.order.count(),
    db.trade.count(),
    db.outbox.count({ where: { sent: false } }),
    db.marketEvent.findMany({ take: 50, orderBy: { createdAt: "desc" } }),
  ]);
  res.json({
    users,
    active,
    orders,
    trades,
    runs: workerStatus.runs,
    engine: !workerStatus.lastSuccess
      ? "Starting"
      : Date.now() - workerStatus.lastSuccess > 10000 || workerStatus.failures
        ? "Degraded"
        : "Running",
    lastCycle: workerStatus.lastSuccess,
    backlog,
    events,
    requests,
    errors: diagnostics,
  });
});
admin.patch("/users/:id/status", async (req, res) => {
  const userId = id.parse(req.params.id),
    suspended = z.boolean().parse(req.body?.suspended);
  check(req.uid !== userId, "Cannot suspend your own account");
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { suspended } });
    if (suspended) await tx.session.deleteMany({ where: { userId } });
    await audit(tx, req.uid, suspended ? "Suspend" : "Restore", userId);
  });
  res.json({ ok: true });
});
admin.patch("/stocks/:id", async (req, res) => {
  const stockId = id.parse(req.params.id),
    active = z.boolean().parse(req.body?.active);
  await db.$transaction(async (tx) => {
    await tx.stock.update({ where: { id: stockId }, data: { active } });
    await audit(
      tx,
      req.uid,
      active ? "Activate" : "Suspend instrument",
      stockId,
    );
  });
  res.json({ ok: true });
});
admin.post("/scenarios", async (req, res) => {
  const data = z
    .object({
      name,
      drift: z.number().min(-0.01).max(0.01),
      noise: z.number().positive().max(5),
    })
    .parse(req.body);
  await db.$transaction([
    db.scenario.create({ data }),
    audit(db, req.uid, "Scenario", data.name),
  ]);
  res.json({ ok: true });
});
admin.post("/market-events", async (req, res) => {
  const data = z
    .object({
      title: name,
      stockId: id.optional(),
      sectorId: id.optional(),
      minute: z.int().min(0).max(374),
      impact: z.number().min(-15).max(15),
    })
    .refine((v) => !!v.stockId !== !!v.sectorId, "Select a stock or a sector")
    .parse(req.body);
  await db.$transaction([
    db.marketEvent.create({ data }),
    audit(db, req.uid, "Event", data.title),
  ]);
  res.json({ ok: true });
});
admin.post("/challenges", async (req, res) => {
  const data = z
    .object({
      name,
      scenarioId: id,
      delay: z.int().min(1).max(10080),
      duration: z.int().min(10).max(1440),
    })
    .parse(req.body);
  const start = new Date(Date.now() + 60000 * data.delay);
  await db.$transaction([
    db.challenge.create({
      data: {
        name: data.name,
        scenarioId: data.scenarioId,
        seed: randomInt(1, 10000000),
        start,
        end: new Date(+start + 60000 * data.duration),
        rates: env.FEE_BPS,
      },
    }),
    audit(db, req.uid, "Challenge", data.name),
  ]);
  res.json({ ok: true });
});
admin.patch("/challenges/:id", async (req, res) => {
  const challengeId = id.parse(req.params.id);
  await db.$transaction(
    async (tx) => {
      const changed = await tx.challenge.updateMany({
        where: { id: challengeId, active: true },
        data: { active: false },
      });
      check(changed.count, "Challenge already closed or unavailable", 409);
      const runs = await tx.run.findMany({
        where: { challengeId, minute: { lt: 375 } },
        select: { id: true, userId: true },
        orderBy: { id: "asc" },
      });
      for (const run of runs) await closeContestRun(tx, run.userId, run.id);
      await audit(tx, req.uid, "Close challenge", challengeId);
    },
    { timeout: 60000 },
  );
  res.json({ ok: true });
});
