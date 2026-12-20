export const eligible = (
  side: string,
  type: string,
  quote: bigint,
  level: bigint,
) =>
  type === "MARKET" ||
  (side === "BUY" || type === "STOP" ? quote <= level : quote >= level);
