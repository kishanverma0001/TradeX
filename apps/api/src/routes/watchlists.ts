import { Router } from "express";
import { z } from "zod";
import { db, id, check } from "../config";
import { name, symbol } from "../../../../packages/shared";
export const watchlists = Router();
watchlists.get("/", async (req, res) =>
  res.json(
    await db.watchlist.findMany({
      where: { userId: req.uid },
      orderBy: { createdAt: "asc" },
      include: {
        watchItems: {
          orderBy: { rank: "asc" },
          include: { stock: { select: { symbol: true } } },
        },
      },
    }),
  ),
);
watchlists.post("/", async (req, res) =>
  res.status(201).json(
    await db.watchlist.create({
      data: { userId: req.uid, name: name.parse(req.body?.name) },
    }),
  ),
);
watchlists.use("/:id", async (req, _res, next) => {
  check(
    await db.watchlist.count({
      where: { userId: req.uid, id: id.parse(req.params.id) },
    }),
    "Unknown watchlist",
    404,
  );
  next();
});
watchlists.patch("/:id", async (req, res) => {
  const v = z
    .strictObject({
      name: name.optional(),
      items: z.array(id).max(100).optional(),
    })
    .parse(req.body);
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Watchlist" WHERE id = ${req.params.id}::uuid FOR UPDATE`;
    if (v.items) {
      const ids = new Set(v.items);
      const current = await tx.watchItem.findMany({
        where: { watchlistId: req.params.id },
        select: { id: true },
      });
      check(
        ids.size === v.items.length &&
          current.length === ids.size &&
          current.every((item) => ids.has(item.id)),
        "Watchlist changed. Refresh before reordering.",
        409,
      );
    }
    if (v.name)
      await tx.watchlist.update({
        where: { id: req.params.id },
        data: { name: v.name },
      });
    if (v.items)
      for (const [rank, key] of v.items.entries())
        await tx.watchItem.updateMany({
          where: { watchlistId: req.params.id, id: key },
          data: { rank },
        });
  });
  res.json({ ok: true });
});
watchlists.post("/:id/stocks", async (req, res) => {
  const s = await db.stock.findUnique({
    where: { symbol: symbol.parse(req.body?.symbol) },
  });
  check(s?.active, "Invalid stock");
  const watchlistId = req.params.id;
  res.json(
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Watchlist" WHERE id = ${watchlistId}::uuid FOR UPDATE`;
      const last = await tx.watchItem.aggregate({
        where: { watchlistId },
        _max: { rank: true },
      });
      return tx.watchItem.create({
        data: { watchlistId, stockId: s.id, rank: (last._max.rank ?? -1) + 1 },
      });
    }),
  );
});
watchlists.delete("/:id/stocks/:symbol", async (req, res) =>
  res.json(
    await db.watchItem.deleteMany({
      where: {
        watchlistId: req.params.id,
        stock: { symbol: symbol.parse(req.params.symbol) },
      },
    }),
  ),
);
