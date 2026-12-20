# TradeX API

Use the [OpenAPI contract](../apps/web/public/openapi.json) or open [the local specification](http://localhost:5173/openapi.json). The base path is `/api/v1`. Send JSON, include the HTTP-only session cookie and use the configured web origin. Every write requires the custom header `X-TradeX: 1`. Login, signup, guest, verification, reset and public routes work without a session. Admin checks run server-side.

Successful responses are JSON objects or arrays. OAuth redirects use HTTP 302. Errors have an `error` string. Invalid inputs return 400 or 422. Authentication and access failures return 401 or 403. Missing or unowned resources typically return 404. Duplicates and stale quotes return 409, throttling returns 429 and uploads above the request limit return 413.

## Paper order example

After sign-in, get the session ID from `GET /runs` and the latest `run.seq` from its snapshot. Send this JSON to preview. On confirmation, include the returned `quote` as `expectedQuote` and use the preview’s `seq`. The server verifies the quote under the run lock. A 409 requires a fresh review. Add a fresh UUID in `Idempotency-Key` for each new intent and reuse it only to retry that intent.

```json
{
  "symbol": "NILA",
  "side": "BUY",
  "product": "DELIVERY",
  "type": "LIMIT",
  "qty": 10,
  "price": 120000,
  "seq": 0
}
```

Prices are integer paise. Omit price for MARKET. LIMIT uses price as its ceiling or floor. STOP is sell-only and uses price as its trigger. Products are DELIVERY and INTRADAY. The server rejects quotes older than two sequence increments. Playback actions are play, pause, step, speed and nextDay. Use speed 1, 5 or 15. For research, use dataset kind HISTORY and a strategy name of SMA, EMA, RSI, MACD or Bollinger. Brokerage and slippage are basis points. Alerts use ABOVE or BELOW in paise and MOVE or DRAWDOWN in hundredths of a percentage point. Journal details are a flat map of short strings or numbers. Image is base64 PNG.

Disabling an instrument blocks purchases. Resting buy orders for a disabled instrument are cancelled and their cash released at the next matching cycle, unless they expire at close. Existing holders may still sell. A paused account can cancel a reservation manually.

## Socket.IO

Connect with the same cookie, web origin, WebSocket transport and `auth.run` set to an owned UUID. Join is server-side. Refresh the snapshot on reconnect. Messages carry `runId`, `seq`, `ordinal` and `data`. Deduplicate by run, sequence and ordinal so several events of the same type can arrive in one tick. The live client treats simulation status as a committed invalidation signal.

- Market events include `market:update`, `stock:price`, `candle:update`, `candle:closed`, `simulation:time` and `simulation:status`.
- Private changes include `order:placed`, `order:executed`, `order:cancelled`, `order:rejected`, `portfolio:update`, `wallet:update`, `notification:new` and `alert:triggered`. A tick can produce several fills. Read the ledger for the complete batch.

## Authentication

| Method | Path                    | Purpose                         | JSON fields                       |
| ------ | ----------------------- | ------------------------------- | --------------------------------- |
| POST   | `/auth/register`        | Create a practice account       | name email password confirm terms |
| POST   | `/auth/login`           | Start a session                 | email password remember?          |
| POST   | `/auth/guest`           | Start a four-hour guest session | —                                 |
| GET    | `/auth/options`         | Discover Google availability    | —                                 |
| GET    | `/auth/google`          | Begin Google OAuth              | —                                 |
| GET    | `/auth/google/callback` | Finish OAuth                    | —                                 |
| POST   | `/auth/forgot-password` | Request a recovery email        | email                             |
| POST   | `/auth/verify-email`    | Confirm an email                | token                             |
| POST   | `/auth/reset-password`  | Replace a forgotten password    | token password                    |

## Account

| Method | Path                    | Purpose                                   | JSON fields      |
| ------ | ----------------------- | ----------------------------------------- | ---------------- |
| GET    | `/auth/me`              | Read current user and profile             | —                |
| POST   | `/auth/logout`          | Revoke current session                    | —                |
| POST   | `/auth/change-password` | Change password and revoke other sessions | current password |
| POST   | `/auth/resend`          | Resend verification email                 | —                |
| GET    | `/auth/sessions`        | List active sessions                      | —                |
| DELETE | `/auth/sessions/{id}`   | Revoke owned session                      | —                |
| GET    | `/users/profile`        | Read profile                              | —                |
| PATCH  | `/users/profile`        | Edit display name                         | name             |
| PATCH  | `/users/preferences`    | Edit theme and notification preference    | theme? notify?   |

## Market

| Method | Path                               | Purpose                  | JSON fields  |
| ------ | ---------------------------------- | ------------------------ | ------------ |
| GET    | `/stocks`                          | List visible quotes      | —            |
| GET    | `/stocks/search`                   | Search by symbol or name | —            |
| GET    | `/stocks/{symbol}`                 | Read one quote           | —            |
| GET    | `/markets/overview`                | Summarize the market     | —            |
| GET    | `/markets/indices`                 | Four synthetic indices   | —            |
| GET    | `/markets/gainers`                 | Positive movers          | —            |
| GET    | `/markets/losers`                  | Negative movers          | —            |
| GET    | `/markets/sectors`                 | Sector performance       | —            |
| GET    | `/watchlists`                      | List ordered watchlists  | —            |
| POST   | `/watchlists`                      | Create watchlist         | name         |
| PATCH  | `/watchlists/{id}`                 | Rename or reorder items  | name? items? |
| POST   | `/watchlists/{id}/stocks`          | Add a stock              | symbol       |
| DELETE | `/watchlists/{id}/stocks/{symbol}` | Remove a stock           | —            |

## Simulation

| Method | Path                                 | Purpose                       | JSON fields                                            |
| ------ | ------------------------------------ | ----------------------------- | ------------------------------------------------------ |
| GET    | `/scenarios`                         | Available scenarios           | —                                                      |
| GET    | `/datasets`                          | Completed synthetic datasets  | —                                                      |
| GET    | `/runs`                              | List private sessions         | —                                                      |
| POST   | `/runs`                              | Create practice or replay     | scenarioId datasetId? pre?                             |
| GET    | `/runs/{id}`                         | Read session clock            | —                                                      |
| GET    | `/runs/{id}/snapshot`                | Market and account snapshot   | —                                                      |
| GET    | `/runs/{id}/candles`                 | Read visible OHLCV bars       | —                                                      |
| POST   | `/runs/{id}/control`                 | Change playback               | action speed?                                          |
| POST   | `/runs/{id}/orders/preview`          | Validate estimated order      | symbol side product type qty price? seq expectedQuote? |
| POST   | `/runs/{id}/orders`                  | Place a full-fill paper order | symbol side product type qty price? seq expectedQuote? |
| GET    | `/runs/{id}/orders`                  | List orders                   | —                                                      |
| GET    | `/runs/{id}/orders/{orderId}`        | Inspect order history         | —                                                      |
| POST   | `/runs/{id}/orders/{orderId}/cancel` | Cancel open order             | —                                                      |
| GET    | `/runs/{id}/portfolio`               | Value account                 | —                                                      |
| GET    | `/runs/{id}/holdings`                | Delivery holdings             | —                                                      |
| GET    | `/runs/{id}/positions`               | Intraday positions            | —                                                      |
| GET    | `/runs/{id}/trades`                  | Executions                    | —                                                      |
| GET    | `/runs/{id}/performance`             | Equity history                | —                                                      |
| GET    | `/runs/{id}/wallet`                  | Cash and reservations         | —                                                      |
| GET    | `/runs/{id}/transactions`            | Immutable cash ledger         | —                                                      |

## Research

| Method | Path                            | Purpose                              | JSON fields                                                                |
| ------ | ------------------------------- | ------------------------------------ | -------------------------------------------------------------------------- |
| GET    | `/runs/{id}/analytics`          | Summary metrics                      | —                                                                          |
| GET    | `/runs/{id}/analytics/pnl`      | Realised results                     | —                                                                          |
| GET    | `/runs/{id}/analytics/drawdown` | Drawdown series                      | —                                                                          |
| GET    | `/runs/{id}/analytics/calendar` | Activity calendar                    | —                                                                          |
| GET    | `/journal`                      | Private journal                      | —                                                                          |
| GET    | `/journal/{id}`                 | Read entry including attachment      | —                                                                          |
| POST   | `/journal`                      | Create journal entry                 | runId details image?                                                       |
| PATCH  | `/journal/{id}`                 | Edit journal entry                   | runId details image?                                                       |
| DELETE | `/journal/{id}`                 | Remove private note                  | —                                                                          |
| GET    | `/strategies`                   | List private named configurations    | —                                                                          |
| POST   | `/strategies`                   | Create named configuration           | name config                                                                |
| PATCH  | `/strategies/{id}`              | Replace name and settings            | name config                                                                |
| DELETE | `/strategies/{id}`              | Delete configuration, retain results | —                                                                          |
| POST   | `/backtests`                    | Run and save strategy                | symbol datasetId name capital fast slow qty stop target brokerage slippage |
| GET    | `/backtests`                    | Compare saved tests                  | —                                                                          |
| GET    | `/backtests/{id}`               | Inspect results                      | —                                                                          |

The strategy `config` uses the same fields as a backtest, including starting capital in paise. Names are unique per user. Only completed `HISTORY` recordings are eligible. A saved test retains its original inputs after a strategy changes.

## Community

| Method | Path                           | Purpose                                     | JSON fields             |
| ------ | ------------------------------ | ------------------------------------------- | ----------------------- |
| GET    | `/notifications/unread-count`  | All unread messages for this account        | —                       |
| GET    | `/notifications`               | Private inbox, 100 per page with `?offset=` | —                       |
| PATCH  | `/notifications/{id}/read`     | Mark one or all read                        | —                       |
| DELETE | `/notifications/{id}`          | Delete message                              | —                       |
| POST   | `/alerts`                      | Create one-shot alert                       | runId symbol type level |
| GET    | `/alerts`                      | Session alerts                              | —                       |
| DELETE | `/alerts/{id}`                 | Remove alert                                | —                       |
| GET    | `/challenges`                  | Available contests                          | —                       |
| POST   | `/challenges/{id}/join`        | Register before start                       | —                       |
| GET    | `/challenges/{id}/leaderboard` | Ranked public scores                        | —                       |

## Administration

| Method | Path                       | Purpose                        | JSON fields                            |
| ------ | -------------------------- | ------------------------------ | -------------------------------------- |
| GET    | `/admin/dashboard`         | Health counts and recent logs  | —                                      |
| GET    | `/admin/users`             | List registered users          | —                                      |
| PATCH  | `/admin/users/{id}/status` | Suspend or restore account     | suspended                              |
| PATCH  | `/admin/stocks/{id}`       | Manage instrument availability | active                                 |
| POST   | `/admin/scenarios`         | Add scenario                   | name drift noise                       |
| POST   | `/admin/market-events`     | Schedule event                 | title stockId? sectorId? minute impact |
| POST   | `/admin/challenges`        | Schedule contest               | name scenarioId delay duration         |
| PATCH  | `/admin/challenges/{id}`   | Close contest                  | —                                      |
| GET    | `/admin/audit-logs`        | Inspect audit history          | —                                      |

## Public

| Method | Path       | Purpose                 | JSON fields |
| ------ | ---------- | ----------------------- | ----------- |
| GET    | `/health`  | Database readiness      | —           |
| GET    | `/preview` | Synthetic chart preview | —           |
