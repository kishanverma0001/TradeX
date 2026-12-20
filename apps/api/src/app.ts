import express, { type ErrorRequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import cors from "cors";
import helmet from "helmet";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";
import { db, env, log, Problem } from "./config";
export const app = express();
app.disable("x-powered-by");
app.set("json replacer", (_key: string, v: unknown) =>
  typeof v === "bigint" ? Number(v) : v,
);
if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
app.use(
  helmet(),
  cors({ origin: env.APP_ORIGIN, credentials: true }),
  rateLimit({
    windowMs: 60000,
    limit: 900,
    handler: () => {
      throw new Problem("Too many requests", 429);
    },
  }),
);
app.use(
  (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    res.on("finish", () => {
      requests.unshift({
        time: new Date(),
        path: req.path,
        status: res.statusCode,
      });
      requests.splice(100);
      log.info({ method: req.method, path: req.path, status: res.statusCode });
    });
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      (req.get("origin") !== env.APP_ORIGIN || req.get("x-tradex") !== "1")
    )
      throw new Problem("Invalid request origin", 403);
    next();
  },
  express.json({ limit: "1mb" }),
);
const api = express.Router();
api.get("/health", async (_req, res) => {
  res.setHeader("X-TradeX-Service", "api");
  await db.$queryRaw`SELECT 1`;
  res.json({ status: "ok" });
});
import { auth, guard, users } from "./routes/auth";
api.use("/auth", auth);
import { preview } from "./services/market";
api.get("/preview", async (req, res) =>
  res.json(
    await preview(
      String(req.query.symbol || "NILA"),
      [1, 5, 15, 30].includes(Number(req.query.interval))
        ? Number(req.query.interval)
        : 1,
    ),
  ),
);
api.use(guard);
api.use("/users", users);
import { watchlists } from "./routes/watchlists";
api.use("/watchlists", watchlists);
import { markets } from "./routes/markets";
api.use(markets);
import { orders } from "./routes/orders";
api.use(orders);
import { research } from "./routes/research";
api.use(research);
import { community, admin, diagnostics, requests } from "./routes/community";
api.use(community);
api.use("/admin", admin);

app.use("/api/v1", api);
app.use(() => {
  throw new Problem("Route not found", 404);
});
const errors = diagnostics;
const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2025") err = new Problem("Record not found", 404);
    else if (err.code === "P2003")
      err = new Problem("Invalid related record", 422);
  }
  const status =
    err instanceof Problem
      ? err.status
      : err instanceof ZodError
        ? 422
        : err instanceof Prisma.PrismaClientKnownRequestError &&
            err.code === "P2002"
          ? 409
          : err.status === 413
            ? 413
            : err.status === 400
              ? 400
              : 500;
  if (status === 500) {
    errors.unshift({ at: new Date(), code: err.code || err.name });
    errors.splice(100);
    log.error({ code: err.code, name: err.name });
    if (process.env.NODE_ENV !== "production")
      console.error(
        err.name,
        err.code,
        err.stack
          ?.split("\n")
          .filter((s: string) => s.includes(" at "))
          .slice(-4),
      );
  }
  res.status(status).json({
    error:
      err instanceof Problem
        ? err.message
        : err instanceof ZodError
          ? err.issues.map((i) => i.path.join(".") + " " + i.message).join(", ")
          : status === 409
            ? "Already exists"
            : status === 413
              ? "Payload too large"
              : status === 400
                ? "Invalid JSON"
                : "Unexpected server error",
  });
};
app.use(errorHandler);
