import { insert, stockList } from "./market";
import { series } from "../../../../packages/engine/simulation";
import { chartTime } from "../../../../packages/shared";
import { randomInt } from "node:crypto";
import { type Tx, env } from "../config";
import { capital } from "../../../../packages/shared";
import type { Challenge, Dataset } from "@prisma/client";
export async function createRun(
  tx: Tx,
  userId: string,
  name: string,
  scenarioId: string,
  options: {
    challenge?: Challenge;
    dataset?: Dataset;
    minute?: number;
    playing?: boolean;
  } = {},
) {
  const { challenge, dataset, minute = -1, playing = true } = options;
  const run = await tx.run.create({
    data: {
      userId,
      name,
      scenarioId,
      seed: challenge?.seed ?? dataset?.seed ?? randomInt(1, 2 ** 30),
      challengeId: challenge?.id,
      datasetId: dataset?.id,
      minute,
      playing,
      rates: challenge?.rates ?? env.FEE_BPS,
      wallet: {
        create: {
          ledgers: {
            create: {
              kind: "OPENING",
              amount: capital,
              balance: capital,
              description: "Virtual starting capital",
            },
          },
        },
      },
    },
  });
  if (minute >= 0 && !dataset) {
    const scenario = await tx.scenario.findUniqueOrThrow({
      where: { id: scenarioId },
    });
    await insert(
      tx,
      series(
        await stockList(tx),
        scenario,
        run.seed,
        minute + 1,
        challenge
          ? []
          : await tx.marketEvent.findMany({
              where: { minute: { lte: minute } },
            }),
      ),
      { runId: run.id },
    );
  }
  await tx.snapshot.createMany({
    data: Array.from({ length: Math.max(1, minute + 1) }, (_, i) => ({
      runId: run.id,
      time: chartTime(0, Math.min(i, minute)),
      equity: capital,
    })),
  });
  return run;
}
export async function account(
  tx: Tx,
  email: string,
  name: string,
  password: string | null,
  guest = false,
  googleId?: string,
) {
  const user = await tx.user.create({
    data: {
      email,
      password,
      guest,
      googleId,
      verified: !!googleId,
      ...(googleId && email === env.ADMIN_EMAIL
        ? { role: "ADMIN" as const }
        : {}),
      profile: { create: { name } },
    },
  });
  const stocks = await tx.stock.findMany({
    where: {
      symbol: {
        in: [
          "NILA",
          "SAHYADRI",
          "TARA",
          "AROHA",
          "KAVERI",
          "NEER",
          "VAYA",
          "RASA",
        ],
      },
    },
    orderBy: { symbol: "asc" },
  });
  await tx.watchlist.create({
    data: {
      name: "My watchlist",
      userId: user.id,
      watchItems: {
        create: stocks.map((s, rank) => ({ stockId: s.id, rank })),
      },
    },
  });
  const scenario = await tx.scenario.findUniqueOrThrow({
    where: { name: "Normal" },
  });
  await createRun(tx, user.id, "Practice", scenario.id, { minute: 65 });
  return user;
}
