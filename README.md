# TradeX

![React 19](https://img.shields.io/badge/React-19-087ea4) ![TypeScript 5](https://img.shields.io/badge/TypeScript-5-3178c6) ![Express 5](https://img.shields.io/badge/Express-5-24292f) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Prisma_6-336791) ![Socket.IO 4](https://img.shields.io/badge/Socket.IO-4-222222) ![Playwright](https://img.shields.io/badge/Playwright-e2e-27864b)

[Quick start](#run-locally) · [Architecture](#architecture) · [Order execution](#order-execution) · [QA evidence](docs/qa.md) · [Three-minute demo & interview guide](INTERVIEW_PREPARATION.md)

**Indian stock market simulator, paper trading and portfolio analytics**

TradeX lets a learner practise trading with ₹10,00,000 in virtual capital, replay decisions and inspect how execution costs and risk affect an account. It generates prices for fictional companies. It has no exchange connection, market-data key, paid feed or broker integration.

![Desktop trading terminal](docs/screenshots/trading-terminal-1440.png)

## Why build it?

Learning order execution is difficult when an exchange is closed and a live portfolio carries financial risk. TradeX models the parts that can be tested locally. A reproducible market drives the chart, portfolio and matching engine. Users can pause a session, repeat a scenario and compare outcomes without changing their main practice wallet.

## Run locally

**Already running?** Open [TradeX](http://localhost:5173). On subsequent starts, run `npm run db:local` in one terminal and `npm run dev` in another. Both commands recognize running services. Keep the terminals that actually started them open. To stop them, press Ctrl+C in the original app terminal, then the database terminal.

### First-time setup

Use Node.js 22.13+ and npm. In the project root run these commands.

```sh
cp -n .env.example .env
npm install
npm run db:local
```

Leave PostgreSQL running. Open a second terminal in the same directory.

```sh
npm run db:migrate
npm run db:seed
npm run dev
```

Open [TradeX](http://localhost:5173). Choose **Explore Demo** for an isolated four-hour guest account. No shared credentials are needed. Register to keep a profile. Use a local Mailpit SMTP service on 1025 and open the [inbox](http://127.0.0.1:8025) to test verification or recovery. Set ADMIN_EMAIL before verifying a local admin account. Google buttons appear only when both server credentials are configured.

As an alternative, the Compose configuration starts PostgreSQL, Mailpit, the API and Nginx on an otherwise idle machine.

```sh
docker compose up --build
```

[Environment variables, PostgreSQL setup, backups and deployment](docs/deployment.md) · [Verification log](BUILD_STATUS.md)

## Updating an existing workspace

Keep your existing `.env` and PostgreSQL data directory. After installing updated dependencies, run `npm run db:migrate` and `npm run db:seed` once. The second migration adds saved strategies and activity indexes. Seeding adds missing recordings by name. Restart the API if it was already using an older generated Prisma client.

## Product tour

| Area      | Capabilities                                                                                                            |
| --------- | ----------------------------------------------------------------------------------------------------------------------- |
| Markets   | 50 symbols in 12 sectors, four calculated indices, eight regimes, scheduled events, circuit and tick limits             |
| Terminal  | Multi-list watchlists, interactive candle and line charts, six indicators, volume, execution markers and pending levels |
| Orders    | Market, limit and stop-loss sell orders, full fills, reserved cash and shares, cancellation, intraday closeout          |
| Portfolio | Delivery and intraday views, weighted cost, realised and unrealised P&L, allocation, immutable ledger, CSV export       |
| Research  | Replay at 1×, 5× and 15×, named strategy presets, saved SMA, EMA, RSI, MACD and Bollinger tests, equity and drawdown    |
| Review    | Automatic journal imports, private notes, optional PNG, activity calendar, alerts, analytics, risk calculator           |
| Accounts  | Argon2id passwords, revocable sessions, recovery and verification, theme preference, optional Google OAuth              |
| Community | Opt-in timed challenges for verified users, ranked performance, protected admin actions and audit history               |

### Portfolio and mobile execution

![Dashboard with an active portfolio](docs/screenshots/dashboard-active.png)

<p align="center">
  <img width="30%" alt="Mobile trading terminal" src="docs/screenshots/trading-terminal-390.png">
  <img width="30%" alt="Mobile order entry" src="docs/screenshots/order-ticket-390.png">
  <img width="30%" alt="Order confirmation and costs" src="docs/screenshots/order-review-390.png">
</p>

[Public preview](docs/screenshots/home-1440.png) · [New account](docs/screenshots/dashboard-1440.png) · [Tablet terminal](docs/screenshots/trading-terminal-820.png) · [Phone terminal](docs/screenshots/trading-terminal-390.png) · [Order review](docs/screenshots/order-review-390.png)

For a short demo, choose **Explore Demo**. The fresh dashboard compares the flat cash return to the simulated SIM 50. Switch to **₹ INR** to inspect cash equity. Select a symbol from the watchlist, pause playback, inspect a candle, and review the order cost. After a paper fill, step through a few candles and return to the dashboard to see equity and allocation.

## Architecture

The UI uses React, Vite, TypeScript, Tailwind, React Router, Lucide, Framer Motion, Zustand, React Hook Form, Zod, TanStack Query, Lightweight Charts and Recharts. Express serves JSON and authenticates Socket.IO connections. Prisma persists normalized accounts, market recordings and financial records in PostgreSQL.

```mermaid
flowchart LR
  Web[React] <-->|REST and Socket.IO| API[Express]
  API --> TX[Run transactions]
  TX --> Engine[TypeScript trading engine]
  TX --> SQL[(PostgreSQL)]
  SQL --> Events[Outbox publisher]
  Events --> Web
  API --> Mail[Mailpit]
```

Every run owns its capital and inventory. The engine combines market, sector and individual shocks with drift, mean reversion and events. Each quote is rounded to a simulated tick and bounded by circuits. A full trading day contains 375 one-minute bars. Larger timeframes are aggregated only from available candles. The server serializes order creation, cancellation and matching on the owned run row. Delivery retains its acquisition cost across days. All wallet settlement uses integer paise.

### Database relationships

```mermaid
erDiagram
 User ||--o{ Strategy : saves
 User ||--o{ Run : owns
 Run ||--|| Wallet : funds
 Wallet ||--|{ Ledger : records
 Run ||--o{ Order : receives
 Order ||--o| Trade : executes
 Run ||--o{ Holding : contains
 Stock ||--o{ Holding : values
 Run ||--o{ Snapshot : tracks
 Run ||--o{ Outbox : publishes
```

[Architecture](docs/architecture.md) · [Full database diagram](docs/database.md) · [Trading engine and worked settlement](docs/trading-engine.md) · [Interview questions and résumé bullets](INTERVIEW_PREPARATION.md)

### Market simulation algorithm

1. Generate repeatable market, sector and company shocks from the run seed, day, minute and factor. Companies in one sector share two sources of movement.
2. Apply scheduled events to the previous price at the open. Compute the close as `open × exp(drift + trend + sentiment + reversion + shock)`. Mean reversion pulls toward the previous day’s close.
3. Round prices to ₹0.05 ticks inside the simulated ±20% circuit. Extend the open–close range to form highs and lows and scale volume with shock magnitude.
4. Aggregate visible minutes from 09:15 IST using first open, maximum high, minimum low, last close and summed volume. Replay withholds future bars. Research evaluates completed bars and executes signals at the next open.

### Order execution

```mermaid
flowchart TD
  P[Preview costs and quote] --> C[Confirm with UUID]
  C --> L[Lock owned run in PostgreSQL]
  L --> K{Known key?}
  K -->|Yes| R[Return original or reject changed intent]
  K -->|No| V[Validate quote, session, cash and shares]
  V --> M{Executable at this close?}
  M -->|No| H[Reserve cash or shares]
  H -->|Next matching cycle under lock| M
  H -->|Cancel or expire| X[Release reservation]
  M -->|Yes| F[Commit trade, wallet, ledger, holdings and outbox]
  F --> S[Notify subscribed client via Socket.IO]
```

**Check the arithmetic.** Buying 10 shares at ₹100 with ₹0.50 in fees creates ₹1,000.50 of cost. Selling four at ₹110 with ₹0.22 in fees realises ₹439.78 − ₹400.20 = **₹39.58**. The six remaining shares carry ₹600.30 of cost.

## Repository map

```text
apps/
  web/        React pages, charts, stores, styles, public OpenAPI and Nginx
  api/        Express routes, services, session checks, worker and sockets
packages/
  engine/     simulation, matching, accounting, indicators, backtesting, risk
  shared/     validation schemas, constants, formatting and clock
prisma/       relational schema, SQL migrations, seed and database helpers
tests/        unit, PostgreSQL integration and browser suites
docs/         guides, diagrams and browser screenshots
.github/      CI workflow
compose.yaml  local four-service stack
```

## API reference

The [endpoint guide](docs/api.md) covers HTTP and Socket.IO. Import the [OpenAPI file](apps/web/public/openapi.json) or access [the local API schema](http://localhost:5173/openapi.json). Check [readiness](http://localhost:5173/api/v1/health) while the servers are running.

Requests use `/api/v1`. Send the session cookie, the configured web origin and `X-TradeX: 1` on authenticated writes. Prices are integer paise.

| Method and path                           | Purpose                                                                     |
| ----------------------------------------- | --------------------------------------------------------------------------- |
| `GET /health`                             | Check readiness                                                             |
| `GET /runs`                               | Find an owned simulation                                                    |
| `POST /runs/{id}/orders/preview`          | Review the quote and estimated costs                                        |
| `POST /runs/{id}/orders`                  | Submit the reviewed sequence and expectedQuote with an Idempotency-Key UUID |
| `GET /runs/{id}/orders/{orderId}`         | Inspect order history                                                       |
| `POST /runs/{id}/orders/{orderId}/cancel` | Release an open reservation                                                 |

Retry a lost response with the same key and payload. If the quote changes, review again before placing a new order. See the [JSON example](docs/api.md#paper-order-example).

## Testing results

The [20 December 2026 local QA run](docs/qa.md) recorded **57 passing tests** after fixes and reruns on macOS with Node 22.20, PostgreSQL and Chrome.

| Suite               | Passed | Evidence                                                                      |
| ------------------- | -----: | ----------------------------------------------------------------------------- |
| Unit                |     25 | Accounting, matching, indicators and simulation                               |
| Integration         |     19 | 373 requests covering 88 documented operations, zero unexpected 5xx responses |
| Browser             |     10 | Account, trading, replay, journal and export workflows                        |
| Visual and controls |      3 | Route sweep at 1440, 820 and 390 px plus control checks                       |

These results describe local functional coverage. Production latency and throughput remain unmeasured.

```sh
npm run lint
npm run typecheck
npm run db:verify
npm test
npm run test:integration
npm run build
npx playwright install chromium
npm run test:e2e
npm run test:visual
```

[Latest QA report](docs/qa.md) · [HTTP operation coverage](docs/qa-http.md)

`npm run db:verify` uses a read-only transaction against the configured application database. It reports aggregate counts and fails on inconsistent cash, holdings, trades, reservations, closing valuations or recordings. `npm run test:integration` checks for at least one successful response per documented HTTP operation and rejects unexpected 5xx responses. Its local `.data/api-qa.log` contains only HTTP methods, route templates and status codes.

The optional visual suite captures the six public and 21 workspace routes at 1440, 820 and 390 pixels in `.data/review/`. It checks browser errors, internal links and page width, exercises the chart crosshair and themes, and opens order dialogs. Review the captured images manually for appearance. Run browser suites sequentially. The visual suite creates a guest and paper trades in the test database and temporarily grants that guest access to the admin view for the screenshot. A separate test creates a temporary admin fixture for the password change, event, scenario and challenge forms. Both fixtures are demoted after the checks. Keep these captures local because the admin view lists test users.

The local PostgreSQL helper creates a separate test database. Integration tests migrate and seed it. Build before running the browser suite. Playwright starts the compiled API on 4114 and Vite preview on 5184 with the test database, creates test users and writes screenshots to docs/screenshots. Use a disposable database for CI. The Mailpit test skips if the inbox is unavailable. Production builds emit apps/api/dist and apps/web/dist. See [BUILD_STATUS.md](BUILD_STATUS.md) for tested environments and exceptions.

## Limits and future work

- This is a single-API educational application. The clock, dispatch worker, rate limits and recent request log are process-local. Multi-instance deployments need coordination and a shared adapter.
- One synthetic minute is the smallest execution step. Fills assume unlimited liquidity. No exchange holiday schedule, corporate accounting, short selling, leverage or deposits are supported.
- Each seeded scenario has two replay recordings. Two separate research recordings are available. The journal shows the latest 500 entries per run and the comparison table shows the latest 100 backtests. Additional sessions, richer order-book simulation and walk-forward evaluation would extend the experiments.
- The local helper stores database files under .data. Expired guest sessions become inaccessible. Financial history remains in PostgreSQL. Define retention and privacy policies before offering a public service.
- The standalone local deployment is tested. Docker, hosted CI and optional Google OAuth require separate validation in their target environments.

**Simulation • Virtual Money** — All securities, charges, market hours and returns are educational simulations. There is no real execution or personalized investment advice.

Charts use [TradingView Lightweight Charts™](https://www.tradingview.com/), copyright © 2026 TradingView, Inc., under the [Apache 2.0 license](apps/web/public/charts-license.txt).
