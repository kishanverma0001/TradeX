import "dotenv/config";
import { PrismaClient, Prisma } from "@prisma/client";
import { z } from "zod";
import pino from "pino";
export const env = z
  .object({
    DATABASE_URL: z.string().startsWith("postgres"),
    APP_ORIGIN: z.url(),
    PORT: z.coerce.number().int().default(4100),
    SMTP_HOST: z.string().default("localhost"),
    SMTP_PORT: z.coerce.number().default(1025),
    MAIL_FROM: z.string().default("tradex@localhost"),
    ADMIN_EMAIL: z.string().optional(),
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    COOKIE_SECURE: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    FEE_BPS: z
      .string()
      .default("5,0,0,0,0")
      .transform((v) => v.split(",").map(Number))
      .pipe(z.array(z.int().min(0).max(100)).length(5)),
  })
  .parse(process.env);
if (env.APP_ORIGIN.startsWith("https:") && !env.COOKIE_SECURE)
  throw Error("Set COOKIE_SECURE=true with HTTPS");
export const db = new PrismaClient({
  transactionOptions: { timeout: 20000, maxWait: 10000 },
});
export type Tx = Prisma.TransactionClient;
export const log = pino({ level: process.env.VITEST ? "silent" : "info" });
export class Problem extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export const id = z.uuid();
export function check(
  value: unknown,
  message: string,
  status = 400,
): asserts value {
  if (!value) throw new Problem(message, status);
}
export const json = (data: unknown) =>
  JSON.parse(
    JSON.stringify(data, (_, v) => (typeof v === "bigint" ? Number(v) : v)),
  );
