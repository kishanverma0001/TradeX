import { Server } from "socket.io";
import type { Server as Http } from "node:http";
import { env, db, log, id } from "../config";
import { session } from "../routes/auth";
import { owned } from "../services/market";
import { advance, unpack, type EventMap } from "../services/live";
export const workerStatus = { lastSuccess: 0, runs: 0, failures: 0 };
export function live(server: Http) {
  const io = new Server(server, {
    cors: { origin: env.APP_ORIGIN, credentials: true },
    allowRequest: (req, done) =>
      done(null, req.headers.origin === env.APP_ORIGIN),
  });
  io.use(async (socket, next) => {
    try {
      const s = await session(socket.handshake.headers.cookie),
        run = id.parse(socket.handshake.auth.run);
      await owned(db, s.userId, run);
      socket.data = { run, user: s.userId, sid: s.id };
      next();
    } catch {
      next(Error("Unauthorized"));
    }
  });
  io.on("connection", (s) => {
    s.join("run:" + s.data.run);
    s.join("user:" + s.data.user);
  });
  let busy = false,
    lastClean = 0;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      if (Date.now() - lastClean > 3600000) {
        lastClean = Date.now();
        await db.token.deleteMany({ where: { expires: { lt: new Date() } } });
        await db.session.deleteMany({ where: { expires: { lt: new Date() } } });
        await db.outbox.deleteMany({
          where: {
            sent: true,
            createdAt: { lt: new Date(Date.now() - 86400000) },
          },
        });
      }
      const sockets = [...io.sockets.sockets.values()];
      const active = await db.session.findMany({
        where: {
          id: { in: sockets.map((s) => s.data.sid) },
          expires: { gt: new Date() },
          user: { suspended: false },
        },
        select: { id: true },
      });
      for (const s of sockets)
        if (!active.some((a) => a.id === s.data.sid)) s.disconnect(true);
      const runs = await db.run.findMany({
        where: {
          playing: true,
          OR: [
            { id: { in: sockets.map((s) => s.data.run) } },
            { challengeId: { not: null } },
            { orders: { some: { status: "OPEN" } } },
            { holdings: { some: { product: "INTRADAY", qty: { gt: 0 } } } },
            { alerts: { some: { fired: false } } },
          ],
        },
        select: {
          id: true,
          userId: true,
          lastTick: true,
          speed: true,
          challengeId: true,
        },
      });
      let failures = 0;
      await Promise.allSettled(
        runs
          .filter(
            (r) =>
              r.challengeId ||
              Date.now() - r.lastTick.getTime() >= 5000 / r.speed,
          )
          .map((r) =>
            advance(r.userId, r.id).catch((e) => {
              failures++;
              log.error({ code: e.code || e.name }, "Market tick failed");
            }),
          ),
      );
      const pending = await db.outbox.findMany({
        where: { sent: false },
        include: { run: { select: { userId: true } } },
        take: 200,
        orderBy: { createdAt: "asc" },
      });
      for (const item of pending)
        for (const [ordinal, { name, data }] of unpack(
          item.events as EventMap,
        ).entries())
          io.to(
            name === "notification:new"
              ? "user:" + item.run.userId
              : "run:" + item.runId,
          ).emit(name, { runId: item.runId, seq: item.seq, ordinal, data });
      if (pending.length)
        await db.outbox.updateMany({
          where: { id: { in: pending.map((i) => i.id) } },
          data: { sent: true },
        });
      Object.assign(workerStatus, {
        lastSuccess: Date.now(),
        runs: runs.length,
        failures,
      });
    } catch {
      workerStatus.failures++;
      log.warn("Market worker unavailable");
    } finally {
      busy = false;
    }
  }, 150);
  timer.unref();
  server.once("close", () => clearInterval(timer));
  return io;
}
