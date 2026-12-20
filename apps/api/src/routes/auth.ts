import { Router, type RequestHandler, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import { OAuth2Client } from "google-auth-library";
import { z } from "zod";
import { hash, verify, argon2id } from "argon2";
import { createTransport } from "nodemailer";
import { randomBytes, createHash } from "node:crypto";
import { type User } from "@prisma/client";
import { db, env, check, Problem, id, log, type Tx } from "../config";
import { account } from "../services/accounts";
import {
  login,
  register,
  email,
  password,
  name,
} from "../../../../packages/shared";
// Express request augmentation.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      uid: string;
      sid: string;
      admin: boolean;
    }
  }
}
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const token = () => randomBytes(32).toString("hex");
export const cookie = (cookies = "", key = "tx") =>
  cookies
    .split(/;\s*/)
    .find((s) => s.startsWith(key + "="))
    ?.slice(key.length + 1) || "";
const opts = {
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: "lax" as const,
  path: "/",
};
const encrypt = (p: string) => hash(p, { type: argon2id });
export const auth = Router();
const throttle = rateLimit({
  windowMs: 60000,
  limit: 20,
  handler: () => {
    throw new Problem("Please retry in a minute", 429);
  },
});
export async function session(cookies?: string) {
  const s = await db.session.findUnique({
    where: { digest: digest(cookie(cookies)) },
    include: { user: true },
  });
  check(
    s && s.expires > new Date() && !s.user.suspended,
    "Sign in to continue",
    401,
  );
  return s;
}
export const guard: RequestHandler = async (req, _res, next) => {
  const s = await session(req.headers.cookie);
  req.uid = s.userId;
  req.sid = s.id;
  req.admin = s.user.role === "ADMIN";
  next();
};
async function enter(user: User, res: Response, remember = false) {
  check(!user.suspended, "Account suspended", 403);
  const raw = token(),
    maxAge = (user.guest ? 4 : remember ? 720 : 24) * 3600000;
  await db.session.create({
    data: {
      userId: user.id,
      digest: digest(raw),
      agent: (res.req.get("user-agent") || "Unknown").slice(0, 160),
      expires: new Date(Date.now() + maxAge),
    },
  });
  res.cookie("tx", raw, { ...opts, maxAge });
}
const smtp = createTransport({
  host: env.SMTP_HOST === "localhost" ? "127.0.0.1" : env.SMTP_HOST,
  port: env.SMTP_PORT,
  connectionTimeout: 3000,
});
async function mail(user: User, purpose: "verify" | "reset") {
  const raw = token();
  await db.token.create({
    data: {
      userId: user.id,
      digest: digest(raw),
      purpose,
      expires: new Date(Date.now() + (purpose === "reset" ? 30 : 1440) * 60000),
    },
  });
  return smtp
    .sendMail({
      from: env.MAIL_FROM,
      to: user.email,
      subject:
        purpose === "reset"
          ? "Reset your TradeX password"
          : "Verify your TradeX email",
      text: env.APP_ORIGIN + "/" + purpose + "#" + raw,
    })
    .then(() => true)
    .catch(async (error) => {
      log.warn({ code: error.code }, "SMTP unavailable");
      await db.token.deleteMany({ where: { digest: digest(raw) } });
      return false;
    });
}
async function consume(tx: Tx, value: string, purpose: string) {
  const t = await tx.token.deleteMany({
    where: { digest: digest(value), purpose, expires: { gt: new Date() } },
  });
  return t.count;
}
auth.post("/register", throttle, async (req, res) => {
  const v = register.parse(req.body),
    p = await encrypt(v.password);
  const user = await db.$transaction((tx) => account(tx, v.email, v.name, p));
  await enter(user, res);
  const verificationSent = await mail(user, "verify");
  res.status(201).json({ ok: true, verificationSent });
});
auth.post("/guest", throttle, async (_req, res) => {
  const user = await db.$transaction((tx) =>
    account(tx, token() + "@guest.invalid", "Demo Trader", null, true),
  );
  await enter(user, res);
  res.status(201).json({ ok: true });
});
auth.post("/login", throttle, async (req, res) => {
  const v = login.parse(req.body);
  const user = await db.user.findUnique({ where: { email: v.email } });
  check(
    user?.password && (await verify(user.password, v.password)),
    "Incorrect email or password",
    401,
  );
  await enter(user, res, v.remember);
  res.json({ ok: true });
});
auth.post("/forgot-password", throttle, async (req, res) => {
  const user = await db.user.findUnique({
    where: { email: email.parse(req.body?.email) },
  });
  if (user && !user.guest) await mail(user, "reset");
  res.json({ ok: true });
});
for (const purpose of ["verify", "reset"]) {
  auth.post(
    purpose === "verify" ? "/verify-email" : "/reset-password",
    throttle,
    async (req, res) => {
      const raw = z.string().length(64).parse(req.body?.token);
      const newPass =
        purpose === "reset"
          ? await encrypt(password.parse(req.body.password))
          : undefined;
      await db.$transaction(async (tx) => {
        const t = await tx.token.findUnique({ where: { digest: digest(raw) } });
        if (t)
          await tx.$queryRaw`SELECT id FROM "User" WHERE id=${t.userId}::uuid FOR UPDATE`;
        check(
          t && (await consume(tx, raw, purpose)),
          "Link expired or invalid",
        );
        const u = await tx.user.findUniqueOrThrow({ where: { id: t.userId } });
        await tx.user.update({
          where: { id: u.id },
          data: {
            verified: true,
            password: newPass,
            ...(u.email === env.ADMIN_EMAIL ? { role: "ADMIN" } : {}),
          },
        });
        if (newPass) {
          await tx.session.deleteMany({ where: { userId: u.id } });
          await tx.token.deleteMany({ where: { userId: u.id, purpose } });
        }
      });
      res.json({ ok: true });
    },
  );
}
const google = !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
const oauth = () =>
  new OAuth2Client(
    env.GOOGLE_CLIENT_ID,
    env.GOOGLE_CLIENT_SECRET,
    env.APP_ORIGIN + "/api/v1/auth/google/callback",
  );
auth.get("/options", (_req, res) => res.json({ google }));
auth.get("/google", throttle, (_req, res) => {
  check(google, "Google is disabled", 404);
  const state = token();
  res
    .cookie("oauth", state, { ...opts, maxAge: 600000 })
    .redirect(
      oauth().generateAuthUrl({ state, scope: ["openid", "email", "profile"] }),
    );
});
auth.get("/google/callback", throttle, async (req, res) => {
  check(
    google &&
      req.query.state &&
      req.query.state === cookie(req.headers.cookie, "oauth"),
    "Invalid OAuth state",
  );
  res.clearCookie("oauth", opts);
  const client = oauth(),
    { tokens } = await client.getToken(z.string().parse(req.query.code));
  const info = (
    await client.verifyIdToken({
      idToken: tokens.id_token!,
      audience: env.GOOGLE_CLIENT_ID,
    })
  ).getPayload();
  check(info?.email_verified && info.email, "Verified email required");
  const user =
    (await db.user.findUnique({ where: { googleId: info.sub } })) ??
    (await db.$transaction((tx) =>
      account(
        tx,
        email.parse(info.email),
        info.name?.slice(0, 48) || "Trader",
        null,
        false,
        info.sub,
      ),
    ));
  await enter(user, res);
  res.redirect("/app/dashboard");
});
auth.use(guard);
auth.get("/me", async (req, res) =>
  res.json(
    await db.user.findUnique({
      where: { id: req.uid },
      select: {
        id: true,
        email: true,
        role: true,
        verified: true,
        guest: true,
        profile: true,
      },
    }),
  ),
);
auth.post("/logout", async (req, res) => {
  await db.session.deleteMany({ where: { id: req.sid } });
  res.clearCookie("tx", opts).json({ ok: true });
});
auth.post("/resend", throttle, async (req, res) => {
  const u = await db.user.findUniqueOrThrow({ where: { id: req.uid } });
  check(!u.guest && !u.verified, "Unavailable");
  check(
    await mail(u, "verify"),
    "Verification email unavailable. Please try again later.",
    503,
  );
  res.json({ ok: true });
});
auth.post("/change-password", throttle, async (req, res) => {
  const v = z.object({ current: password, password }).parse(req.body);
  const u = await db.user.findUniqueOrThrow({ where: { id: req.uid } });
  check(
    u.password && (await verify(u.password, v.current)),
    "Incorrect password",
  );
  const nextPassword = await encrypt(v.password);
  await db.$transaction(async (tx) => {
    // Two concurrent changes must not both accept the same old password.
    const result = await tx.user.updateMany({
      where: {
        id: req.uid,
        password: u.password,
        suspended: false,
        sessions: { some: { id: req.sid, expires: { gt: new Date() } } },
      },
      data: { password: nextPassword },
    });
    check(result.count, "Password or session changed. Sign in again.", 409);
    await tx.session.deleteMany({
      where: { userId: req.uid, id: { not: req.sid } },
    });
    await tx.token.deleteMany({ where: { userId: req.uid, purpose: "reset" } });
  });
  res.json({ ok: true });
});
auth.get("/sessions", async (req, res) =>
  res.json({
    current: req.sid,
    sessions: await db.session.findMany({
      where: { userId: req.uid, expires: { gt: new Date() } },
      select: { id: true, agent: true, expires: true },
    }),
  }),
);
auth.delete("/sessions/:id", async (req, res) => {
  await db.session.deleteMany({
    where: { id: id.parse(req.params.id), userId: req.uid },
  });
  res.json({ ok: true });
});
export const users = Router();
users.get("/profile", async (req, res) =>
  res.json(await db.profile.findUnique({ where: { userId: req.uid } })),
);
users.patch(["/profile", "/preferences"], async (req, res) =>
  res.json(
    await db.profile.update({
      where: { userId: req.uid },
      data: z
        .strictObject({
          name: name.optional(),
          theme: z.enum(["light", "dark"]).optional(),
          notify: z.boolean().optional(),
        })
        .parse(req.body),
    }),
  ),
);
