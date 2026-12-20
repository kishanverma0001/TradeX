import "dotenv/config";
import { randomInt } from "node:crypto";
import { insert, stockList } from "../apps/api/src/services/market";
import { series } from "../packages/engine/simulation";
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
const groups = {
  Banking:
    "VAYA:Vaya Bank|MUDRA:Mudra Union|ARTHA:Artha Trust|DHUN:Dhun Banking|JANVI:Janvi Bank",
  "Information Technology":
    "NILA:Nila Systems|NEER:Neer Digital|VYOM:Vyom Cloud|PRAVA:Prava Tech|LAHAR:Lahar Logic",
  Finance:
    "TARA:Tara Finance|ARYO:Aryo Capital|DRAV:Drav Credit|NIVI:Nivi Leasing",
  Automobile:
    "AROHA:Aroha Motors|YUGA:Yuga Mobility|YANTRA:Yantra Auto|RATH:Rath Wheels",
  Pharmaceutical:
    "JIVA:Jiva Biosciences|AROG:Arog Labs|VEDI:Vedi Health|SANJI:Sanji Pharma",
  Energy:
    "SAHYADRI:Sahyadri Power|URJA:Urja Grid|TAPAN:Tapan Gas|VAHNI:Vahni Power",
  FMCG: "RASA:Rasa Pantry|DAANA:Daana Foods|ANVI:Anvi Essentials|KIRAN:Kiran Organics",
  Infrastructure:
    "SETU:Setu Build|DHAAR:Dhaar Projects|MERA:Mera Roads|SHILA:Shila Realty",
  Telecom:
    "DHVAN:Dhvani Networks|TANTU:Tantu Mobile|KATHA:Katha Signal|ANSH:Ansh Telecom",
  Metals:
    "AYAS:Ayas Steel|KANAK:Kanak Alloy|DHATU:Dhatu Works|RAJAT:Rajat Mining",
  "Consumer Goods":
    "REVA:Reva Home|NAVA:Nava Living|SUTRA:Sutra Apparel|TANA:Tana Textiles",
  "Renewable Energy":
    "KAVERI:Kaveri Solar|SURYA:Surya Cells|PAVAN:Pavan Wind|MEGH:Megh Renewables",
};
let i = 0;
for (const [name, entries] of Object.entries(groups)) {
  const sector = await db.sector.upsert({
    where: { name },
    update: {},
    create: { name },
  });
  for (const s of entries.split("|")) {
    const [symbol, company] = s.split(":");
    await db.stock.upsert({
      where: { symbol },
      update: {},
      create: {
        symbol,
        name: company,
        sectorId: sector.id,
        base: symbol === "NILA" ? 124850 : 12000 + ((i * 23135) % 212000),
        volatility: 0.001 + (i % 5) * 0.00028,
        cap: ["Large", "Mid", "Small"][i % 3],
      },
    });
    i++;
  }
}
const scenarios: [string, number, number][] = [
  ["Normal", 0.00005, 1],
  ["Bullish", 0.00027, 1],
  ["Bearish", -0.00027, 1],
  ["Sideways", 0, 0.48],
  ["Highly volatile", 0, 2.6],
  ["Market crash", -0.0006, 1.8],
  ["Recovery rally", 0.0005, 1.4],
  ["Corporate announcement", 0, 1],
];
for (const [name, drift, noise] of scenarios)
  await db.scenario.upsert({
    where: { name },
    create: { name, drift, noise },
    update: {},
  });
console.log("Seeded", i, "instruments");
const stocks = await stockList(db);
for (const [index, [title]] of scenarios.entries()) {
  const scenario = await db.scenario.findUniqueOrThrow({
    where: { name: title },
  });
  const recordings = [
    { kind: "REPLAY", label: "Session A", seed: 517 + index },
    { kind: "REPLAY", label: "Session B", seed: 1517 + index },
    ...(index < 2
      ? [{ kind: "HISTORY", label: "Research B", seed: 931 + index }]
      : []),
  ];
  for (const { kind, label, seed } of recordings) {
    const name = title + " · " + label;
    if (await db.dataset.findUnique({ where: { name } })) continue;
    const rows = series(stocks, scenario, seed, 375);
    await db.$transaction(
      async (tx) => {
        const dataset = await tx.dataset.create({
          data: { scenarioId: scenario.id, name, kind, complete: true, seed },
        });
        await insert(tx, rows, { datasetId: dataset.id });
      },
      { timeout: 60000 },
    );
    console.log("Generated", name);
  }
  if (index === 0 || index === 3 || index === 5) {
    const name = title + " · ₹10 lakh challenge";
    await db.challenge.upsert({
      where: { name },
      update: {},
      create: {
        name,
        scenarioId: scenario.id,
        seed: randomInt(1, 2 ** 30),
        rates: [5, 0, 0, 0, 0],
        start: new Date(Date.now() + 15 * 60000),
        end: new Date(Date.now() + 47 * 60000),
      },
    });
  }
}
await db.$disconnect();
