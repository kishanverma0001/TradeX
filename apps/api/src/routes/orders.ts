import { Router } from "express";
import { db, id, check } from "../config";
import { orderSchema } from "../../../../packages/shared";
import { submit, cancel } from "../services/trading";
import { owned } from "../services/market";
import { publish, type EventMap } from "../services/live";
export const orders = Router();
orders.post("/runs/:id/orders/preview", async (req, res) =>
  res.json(
    await submit(req.uid, id.parse(req.params.id), orderSchema.parse(req.body)),
  ),
);
orders.post("/runs/:id/orders", async (req, res) => {
  const result = await submit(
    req.uid,
    id.parse(req.params.id),
    orderSchema.parse(req.body),
    id.parse(req.get("Idempotency-Key")),
  );
  if ("reason" in result && result.reason)
    return res.status(422).json({ error: result.reason, order: result });
  res.status(201).json(result);
});
orders.get("/runs/:id/orders/:orderId", async (req, res) => {
  const o = await db.order.findFirst({
    where: {
      id: id.parse(req.params.orderId),
      runId: id.parse(req.params.id),
      run: { userId: req.uid },
    },
    include: { orderEvents: true, trade: true },
  });
  check(o, "Unknown order", 404);
  res.json(o);
});
orders.post("/runs/:id/orders/:orderId/cancel", async (req, res) => {
  res.json(
    await db.$transaction(async (tx) => {
      const r = await owned(tx, req.uid, id.parse(req.params.id), true);
      const o = await tx.order.findFirst({
        where: { id: id.parse(req.params.orderId), runId: r.id },
      });
      check(o, "Unknown order", 404);
      const events: EventMap = {};
      const result = await cancel(tx, r, o, events);
      await publish(tx, r, events);
      return result;
    }),
  );
});
