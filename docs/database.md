# Data model

[Prisma schema](../prisma/schema.prisma) · [Strategy migration](../prisma/migrations/20261220010000_saved_strategies/migration.sql) · [Initial SQL](../prisma/migrations/20261220000000_initial/migration.sql) · [Seed](../prisma/seed.ts)

Every model has a UUID key and creation and update timestamps. The diagram maps the main ownership and reference relationships. The SQL migration adds check constraints, a partial unique index for each wallet's opening transaction, and triggers that prohibit updates and deletes on ledger, trade and audit rows.

```mermaid
erDiagram
 User ||--o| Profile : configures
 User ||--o{ Session : opens
 User ||--o{ Token : verifies
 User ||--o{ Run : owns
 User ||--o{ Watchlist : curates
 Watchlist ||--o{ WatchItem : orders
 Stock ||--o{ WatchItem : appears
 Sector ||--o{ Stock : groups
 Sector o|--o{ MarketEvent : targets
 Stock o|--o{ MarketEvent : targets
 Scenario ||--o{ Dataset : generates
 Scenario ||--o{ Run : controls
 Scenario ||--o{ Challenge : defines
 Challenge o|--o{ Run : includes
 Dataset o|--o{ Run : replays
 Dataset o|--o{ Candle : records
 Run o|--o{ Candle : generates
 Stock ||--o{ Candle : prices
 Run ||--o| Wallet : funds
 Wallet ||--o{ Ledger : posts
 Order o|--o{ Ledger : references
 Run ||--o{ Order : places
 Stock ||--o{ Order : trades
 Order ||--o{ OrderEvent : transitions
 Order ||--o| Trade : fills
 Trade o|--o| Journal : imports
 Run ||--o{ Journal : contains
 User ||--o{ Journal : writes
 User ||--o{ Strategy : saves
 Run ||--o{ Trade : executes
 Stock ||--o{ Trade : prices
 Run ||--o{ Holding : owns
 Stock ||--o{ Holding : values
 Run ||--o{ Snapshot : values
 Run ||--o{ Alert : watches
 Stock o|--o{ Alert : references
 Run o|--o{ Notification : creates
 User ||--o{ Notification : receives
 Run ||--o{ Outbox : queues
 User ||--o{ Backtest : saves
 Stock ||--o{ Backtest : evaluates
 Dataset ||--o{ Backtest : supplies
 User o|--o{ Audit : performs
```

## Storage choices

- A user has one optional Google subject. Profile stores preferences. A token's purpose separates email verification from recovery. Session IDs shown in settings are database record IDs, never the cookie secret.
- A run is a practice session, replay attempt or challenge participation. A unique user and challenge pair prevents repeat entries. Wallet is one-to-one with run. Holdings use a composite key of run, stock and product for intraday and delivery isolation.
- A candle belongs to exactly one dataset or one live run. Uniqueness includes stock, day and minute. Index levels, quote fields and sector breadth are computed from visible bars. Completed historical recordings are separate from replay recordings.
- Order key uniqueness provides idempotency. The execution row stores the total fee in BIGINT and components in JSON. Cash, cost, realised P&L, price and equity use BIGINT paise. Ledger deltas are signed. The SQL constraints guarantee nonnegative free cash and owned inventory.
- Journal details and optional PNG data are private to the owner. Named strategy configurations belong to one user and can be saved without running a test. Strategy inputs and backtest result snapshots including the trade list are JSON on the backtest record. They are independent experiments and have no settlement authority.
- Queries for order, trade and ledger pages accept limit and offset. Snapshots include the latest 500 entries per activity feed plus all open orders. Journal and competition queries are intentionally bounded. The socket outbox is cleared after successful delivery attempts age past a day. Session and token expiry are checked on access and periodically cleaned.

Apply the SQL migration with `npm run db:migrate`. Using schema push alone would omit the custom constraints and triggers. The development helper and local test setup are described in [Deployment](deployment.md).
