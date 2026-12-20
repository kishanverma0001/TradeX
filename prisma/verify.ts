import "dotenv/config";
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
try {
  // Take one consistent, read-only view even if the market is running.
  // Print aggregate counts only. All amounts below are integer paise.
  const [result] = await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      return tx.$queryRaw<Record<string, bigint>[]>`
 WITH cash AS (
 SELECT w.id,w."runId",w.cash,w.reserved,w.charges,w.realised,
 sum(l.amount) AS posted, count(*) FILTER (WHERE l.kind='OPENING' AND l.amount=100000000) AS openings
 FROM "Wallet" w LEFT JOIN "Ledger" l ON l."walletId"=w.id GROUP BY w.id
 ), fills AS (
 SELECT "runId",sum(fee) AS fees,sum(profit) AS pnl FROM "Trade" GROUP BY "runId"
 ), positions AS (
 SELECT "runId","stockId",product,sum(CASE WHEN side='BUY' THEN qty ELSE -qty END) AS shares
 FROM "Trade" GROUP BY 1,2,3
 ), reservations AS (
 SELECT "runId","stockId",product,sum(qty) AS locked FROM "Order" WHERE status='OPEN' AND side='SELL' GROUP BY 1,2,3
 ), assets AS (
 SELECT "runId", sum(cost) AS cost FROM "Holding" GROUP BY 1
 ), marks AS (
 SELECT r.id, sum(h.qty * coalesce(c.close,prior.close,s.base)) AS value
 FROM "Run" r JOIN "Holding" h ON h."runId"=r.id JOIN "Stock" s ON h."stockId"=s.id
 LEFT JOIN "Candle" c ON c."stockId"=h."stockId" AND c.day=r.day AND c.minute=least(374,r.minute)
 AND (c."runId"=r.id OR c."datasetId"=r."datasetId")
 LEFT JOIN "Candle" prior ON prior."stockId"=s.id AND prior."runId"=r.id AND prior.day=r.day-1 AND prior.minute=374
 GROUP BY 1
 )
 SELECT
 (SELECT count(*) FROM "Run") AS runs,
 (SELECT count(*) FROM "Wallet") AS wallets,
 (SELECT count(*) FROM "Order") AS orders,
 (SELECT count(*) FROM "Trade") AS trades,
 (SELECT count(*) FROM "Ledger") AS postings,
 (SELECT count(*) FROM "Dataset" WHERE complete) AS recordings,
 (SELECT count(*) FROM "Candle" WHERE "datasetId" IS NOT NULL) AS recorded_bars,
 (SELECT count(*) FROM "Run" r LEFT JOIN cash w ON r.id=w."runId" WHERE w.id IS NULL OR w.cash<>w.posted OR w.openings<>1) AS bad_cash,
 (SELECT count(*) FROM cash w LEFT JOIN fills f USING ("runId") LEFT JOIN assets a USING ("runId")
  WHERE w.charges<>coalesce(f.fees,0) OR w.realised<>coalesce(f.pnl,0)
  OR w.cash+coalesce(a.cost,0)<>100000000+w.realised) AS bad_cost_or_pnl,
 (SELECT count(*) FROM cash w LEFT JOIN marks m ON m.id=w."runId"
  WHERE (SELECT equity FROM "Snapshot" WHERE "runId"=w."runId" ORDER BY time DESC LIMIT 1)
  IS DISTINCT FROM w.cash+coalesce(m.value,0)) AS bad_equity,
 (SELECT count(*) FROM cash w WHERE w.reserved<>coalesce((SELECT sum(reserved) FROM "Order" WHERE "runId"=w."runId" AND status='OPEN' AND side='BUY'),0)) AS bad_reserved_cash,
 (SELECT count(*) FROM "Holding" h FULL JOIN positions p USING ("runId","stockId",product)
 FULL JOIN reservations r USING ("runId","stockId",product)
 WHERE coalesce(h.qty,0)<>coalesce(p.shares,0) OR coalesce(h.reserved,0)<>coalesce(r.locked,0)
 OR (h.qty=0 AND h.cost<>0)) AS bad_shares,
 (SELECT count(*) FROM "Order" o LEFT JOIN "Trade" t ON t."orderId"=o.id LEFT JOIN "Ledger" l ON l."orderId"=o.id
 LEFT JOIN "Wallet" w ON w.id=l."walletId"
 WHERE (o.status='FILLED')<>(t.id IS NOT NULL) OR (t.id IS NULL)<>(l.id IS NULL)
 OR (o.status<>'OPEN' AND o.reserved<>0)
 OR (o."runId",o."stockId",o.qty,o.side,o.product)<>(t."runId",t."stockId",t.qty,t.side,t.product)
 OR o."runId"<>w."runId" OR l.amount<>t.price*t.qty*(CASE WHEN t.side='BUY' THEN -1 ELSE 1 END)-t.fee) AS bad_fills,
 (SELECT count(*) FROM "Dataset" d CROSS JOIN "Stock" s WHERE d.complete AND
 (SELECT count(*) FROM "Candle" c WHERE c."datasetId"=d.id AND c."stockId"=s.id AND day=0)<>375) AS bad_recordings,
 (SELECT count(*) FROM "Candle" c JOIN "Stock" s ON s.id=c."stockId" WHERE c.open%s.tick<>0 OR c.high%s.tick<>0 OR c.low%s.tick<>0 OR c.close%s.tick<>0 OR c.low>least(c.open,c.close) OR c.high<greatest(c.open,c.close)) AS bad_candles
 `;
    },
    { isolationLevel: "RepeatableRead", timeout: 60000 },
  );
  console.log(
    Object.fromEntries(Object.entries(result).map(([k, v]) => [k, Number(v)])),
  );
  if (Object.entries(result).some(([k, v]) => k.startsWith("bad_") && v !== 0n))
    process.exitCode = 1;
} finally {
  await db.$disconnect();
}
