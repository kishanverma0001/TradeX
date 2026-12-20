# TradeX implementation plan and verification log

Each stage builds on the last. Checkpoints below record what was actually exercised. Integration testing uses a disposable PostgreSQL database. Only virtual funds and generated market data are in scope.

1. Foundation — initialize Git, install a TypeScript workspace, model users, runs, candles, orders and financial constraints in Prisma. Migrate and seed PostgreSQL twice. Set up theme tokens, accessible primitives, Vite proxy and API health checks.
2. Authentication — transactional registration, demo accounts, server sessions and revocation, CSRF, recovery and profile. Verify isolation, initial grant, duplicate registration and sign-in with Supertest.
3. Client — public interactive preview, authentication forms, navigation, dashboard, watchlists and terminal. Check routing, API state and responsive layouts. Tie chart and trade controls to phases 4–5 before browser acceptance.
4. Simulation — deterministic correlated market model, session clock, scenario events, stored one-minute candles, indices, interval aggregation and private live updates. Test determinism, boundaries, OHLC and replay visibility.
5. Execution — row-locked idempotent matching, full fills, reservations, cancellations, square-off, immutable ledger and portfolio. Verify mandated paise example, concurrency and rollback against PostgreSQL.
6. Research — isolated replay, indicators, backtests, journal and analytics, risk sizing and price alerts. Check numerical results, ownership, historical visibility and browser workflows.
7. Community and operations — timed opt-in contests, leaderboard, private notifications and role-checked audited admin tools. Test access and competition rules.
8. Release — production builds, lint, typecheck, automated tests and visual checks. Document setup, limitations, APIs, architecture, interview notes, backup, Docker and CI. No external deployment.

## Full-stack QA · 20 December 2026

See the [QA report](docs/qa.md) and [per-operation HTTP results](docs/qa-http.md) for the most recent verification. Earlier checkpoints below describe the builds tested at those stages.

- Reconciled development data using `npm run db:verify` in a read-only PostgreSQL transaction. All 24 wallets matched the ledger and holdings, and the 18 recordings passed their completeness checks.
- Fixed one-sided exit statistics, exact backtest targets, saved CSV column ordering, order estimates, suspended-stock matching, journal error responses, missing-reference handling, concurrent password changes and notification preference feedback. Added retry controls and live journal refresh.
- All 25 unit tests, 19 integration tests, 10 end-to-end workflows and three visual and control checks passed after fixes and reruns. Recorded at least one successful response for each of 88 documented HTTP operations, including mocked OAuth redirects. All 27 routes passed the 1440, 820 and 390 px page sweep. The additional admin, challenge, replay, session and risk workflows passed on rerun.
- TypeScript, lint, formatting, both builds, Prisma validation and migration status passed. The running development server displayed the home preview and reloaded login. The proxy logged a transient WebSocket reset during a browser page transition. A dedicated two-client test passed reconnect, snapshot parity, ownership and logout checks.

## Frontend review · 20 December 2026

- **Shared interface.** Updated the landing page, five authentication screens and 21 workspace routes. The shared styles cover dark and light palettes, tabular figures, compact tables, navigation, keyboard search, loading skeletons, empty states and reduced motion.
- **Dashboard.** Grouped balances into four cards, added market breadth, and revised watchlists, allocation charts, sector tiles and activity tables. Before the first trade, the one-day dashboard compares the flat cash return to the simulated SIM 50. Select **₹ INR** for the account's rupee series. The chart switches to equity after the first fill.
- **Terminal and orders.** The chart keeps its canvas across quote updates and displays candle OHLC and volume under the crosshair. Revised the indicator and playback controls, price and fee breakdown, and mobile order drawer. Moved the phone trade button into the sticky title so it clears watchlist controls. No changes to API handlers, authentication logic, execution or accounting.
- **Visual QA.** Ran `npm run build`, then `npm run test:e2e` and `npm run test:visual` sequentially. Reviewed Chrome captures of all 27 routes at 1440, 820 and 390 px with a populated test account. The route suite found no uncaught browser exceptions or document overflow. Fixed vertical symbol wrapping, metric grid gaps, clipped chart labels and the mobile button overlap. Also inspected light dashboard and terminal views, the crosshair, mobile ticket and order confirmation. Wide tables scroll horizontally within their panels. Phone and tablet checks used browser viewports. Physical devices and other browser engines remain unverified.
- **Regression checks.** Type checking, lint, the production build, 20 unit tests, 11 PostgreSQL integration tests, five end-to-end workflows and the visual suite passed. A separate check on the running development URL exercised chart type, expanded chart, stock selection and login reload. The public preview fit 320, 375 and 1280 px without document overflow.

[Dashboard with positions](docs/screenshots/dashboard-active.png) · [Terminal](docs/screenshots/trading-terminal-1440.png) · [Mobile ticket](docs/screenshots/order-ticket-390.png) · [Order review](docs/screenshots/order-review-390.png)

## Prior local verification · 20 December 2026

All eight phases have local implementation checkpoints. External checks and coverage limits are listed under Boundaries. The [README](README.md) includes setup, the source map, screenshots and links to [deployment](docs/deployment.md), [API documentation](docs/api.md) and [interview material](INTERVIEW_PREPARATION.md).

| Check                    | Latest outcome                                                                                                                                                                                                                                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Local application        | PostgreSQL and the dev launcher reused the running services. The proxy returned healthy on port 5173. Chrome loaded the home page, guest dashboard, strategy page and trading terminal including a terminal reload with no page errors or failed requests.                                                   |
| PostgreSQL               | Two migrations applied on development and test databases. Repeated seed confirmed 50 instruments, 16 replay recordings and two separate historical datasets. All 18 recordings have 18,750 candles each, or 337,500 total.                                                                                   |
| Static checks and builds | Prisma validation, Prettier checks, ESLint, TypeScript, Vite and esbuild passed. Vite removed two third-party Zod annotations. npm audit reported zero known vulnerabilities at check time.                                                                                                                  |
| Unit                     | 20 passed, including decimal risk sizing, opening drawdown, settlement and two logout redirect checks.                                                                                                                                                                                                       |
| Integration              | 11 passed against the test database. Coverage includes ownership, mock OAuth, settlement and ledger reconciliation, repeated orders, cancellation versus execution, challenge closure, alert batches, watchlist ordering and private saved strategies.                                                       |
| Browser                  | Five Playwright workflows passed with Chrome and Mailpit. The registered trading workflow passed two additional repeat runs. Checks include the mobile navigation drawer, six indicators, stale order review, named strategies, Session B playback, logout and nine screenshots across three viewport sizes. |
| Financial acceptance     | Remaining cash after each fill was ₹9,98,999.50, ₹9,99,439.28 and ₹9,99,979.01. The partial sale realised ₹39.58. Final realised P&L was −₹20.99 with zero shares.                                                                                                                                           |
| Documentation            | All 88 HTTP methods and paths match between the OpenAPI JSON and endpoint guide. Path parameters and response declarations checked. Compose and CI YAML parsed locally.                                                                                                                                      |

One repeat run exposed an intermittent logout redirect. A late 401 response during live refresh could override a successful sign-out. The client now cancels pending requests and protects the selected destination. Earlier rapid page unloads also produced Vite socket reset messages. Added page lifecycle cleanup and exercised normal mobile navigation through the menu. The final browser runs logged no proxy errors. The browser suite still exercises full document navigation and reloads.

## Reassessment against the original brief

The baseline passed 16 unit tests, five database workflows and four browser workflows. The existing builds, migrations, session and wallet initialization, charting, matching, replay cutoff, journal, contests and access controls were working in those checks. The original checkpoints below describe that baseline. The table records the gaps at the start of this review. Each numbered follow-up below records how they were addressed.

| Phase | Partial or missing at review                                                                                                     |
| ----- | -------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Strategies existed only inside saved backtest results. Missing independent storage and recent activity indexes.                  |
| 2     | Email normalization happened after validation. Verification delivery failures were hidden.                                       |
| 3     | Public chart lacked a dashboard view. Reordering could leave conflicting ranks. Movers and period filters needed corrections.    |
| 4     | Multiple events of the same type in one simulated minute overwrote one another.                                                  |
| 5     | Confirmation could use a changed price. The exact settlement example was only exercised in memory.                               |
| 6     | Missing named strategy management and independent replay recording selection. Journal filtering and risk reporting were partial. |
| 7     | Closing a challenge early could leave reserved balances and intraday positions.                                                  |
| 8     | New behavior needs regression coverage and documentation. Docker, remote CI and provider sign-in remain unverified.              |

## Follow-up implementation log

- Phase 1 — Added the user-scoped Strategy table with unique names per account and recent order and trade indexes. Prisma format, generation, validation, local migration and repeated startup passed.
- Phase 2 — Normalized email before validation, made verification delivery failures visible, discarded undelivered tokens, added reset confirmation and cleared consumed URL fragments. Type checking and all five database workflows passed including mixed-case login and expired guest access.
- Phase 3 — Added an interactive public movers panel, directional filters, date-based portfolio ranges, free-share counts, keyboard watchlist ordering, conflict validation, search feedback and dialog errors. Production build and four Playwright workflows passed at three viewport sizes, including the new preview and reset flow.
- Phase 4 — Preserved every same-minute notification, alert and execution with sequence and ordinal identifiers. Adjusted clock drift, initial practice events and drawdown thresholds. Seeded a second recording per scenario. Type checking, 16 unit tests and six database workflows passed including two alerts on one candle.
- Phase 5 — Bound confirmations to the reviewed quote, surfaced trigger and limit prices, rejected fractional ticks and kept all open orders visible. Type checking and eight database workflows passed. The ₹100 buy, ₹110 partial sale and ₹90 exit now test ledger, wallet, holding and fee records through HTTP. Verified expiry and delivery carry-forward.
- Phase 6 — Added named strategy CRUD, backtest comparisons, recording selection, a replay chart and field-specific journal filters. Fixed decimal risk sizing and opening drawdown. Planned-risk buckets use journal stops and flag missing stops. Lint, builds, 18 unit tests, eight database workflows and four browser workflows passed including cross-account protection, preset reload and Session B playback.
- Phase 7 — Closing a contest now locks registration and settles each run at the last published prices, releasing open reservations and closing intraday holdings. Added worker heartbeat and activity counts, paged administration and notifications, and a complete unread count. Lint, type checking and nine database workflows passed, including 103 private messages and early closure with a pending order.
- Phase 8 — Verified the production build, local development reload, API contract, core browser flows and regression fixes. Added a React recovery screen, improved socket and request cleanup, validated PNG chunks, and moved market aggregation into PostgreSQL. The database summaries matched the existing in-memory calculation. Updated setup, architecture and API documentation.

## Original verification history

<details>
<summary>Earlier phase checkpoints and results before reassessment</summary>

- Phase 1 — Git initialized. Installed and locked dependencies with explicit peers after an npm resolver error. Prisma validation, generation and initial migration passed against both local PostgreSQL databases. Seeding twice yielded 50 stocks. Foundation tests passed (2). Docker unavailable on this machine.
- Phase 2 — Auth API and forms implemented. Two Supertest workflows passed on tradex_test covering origin enforcement, registration, duplicates, initial grant, logout, login, token reuse, password reset, session revocation and guest isolation. Tests inject token digests. Later browser checks verified Mailpit. Google OAuth remains untested.
- Phase 3 — Client shell, landing, dashboard, watchlists, terminal and portfolio compiled in the production build. Desktop, tablet and mobile browser checks passed.
- Phase 4 — Seeded correlated candles, private socket worker, session clock and query cutoffs implemented. Determinism, OHLC, circuits and interval aggregation passed in Vitest. Socket authorization and live browser updates passed.
- Phase 5 — Mandatory settlement test passed including all three balances, fees and realised P&L. Three PostgreSQL integration workflows passed including duplicate submissions, insufficient funds and shares, limit reservation, cancellation, stop fills, intraday liquidation, rollback, socket authentication and cross-user denial.
- Phase 6 — Separate replay datasets, strategy storage, indicators, journal, analytics and risk calculator added. Eight unit tests passed. Historical datasets seeded on both databases.
- Phase 7 — Community, alerts, private notifications, sessions and admin tools integrated. Type checking and lint passed. PostgreSQL integration checked role denial, challenge timing, duplicate entry prevention, admin auditing and a gap through a stop.
- Phase 8 — Local release build verified on macOS arm64 with Node 22.20, npm 10, PostgreSQL 19, Mailpit 1.35.1 and Google Chrome. Split production bundles, generated nine screenshots, and documented the database, operating model, API, deployment and interview material. No remote repository or external deployment was created.

### Baseline local verification

| Check                                                              | Outcome                                                                                                                                                                |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prisma generation, format, validation, migration and repeated seed | Passed on local PostgreSQL                                                                                                                                             |
| TypeScript, ESLint and production builds                           | Passed. Vite stripped two unrecognized pure annotations from third-party Zod comments                                                                                  |
| Vitest unit                                                        | 16 passed, including seven startup checks and the exact ₹9,99,979.01 closing balance and −₹20.99 realised P&L                                                          |
| Supertest and PostgreSQL integration                               | 5 workflows passed, including real Socket.IO connections, role checks, wallet rollback, reservation races and replay isolation                                         |
| Playwright on compiled frontend and API                            | 4 workflows passed. Real Mailpit links, signup, login, guest, buy and partial sale, ledger, journal, backtesting, replay, responsive controls, live updates and logout |
| Visual verification                                                | Screenshots captured at 1440 × 960, 820 × 1100 and 390 × 844. Checked dashboard, terminal and landing screens and mobile routes for overflow                           |
| OpenAPI and configuration                                          | 83 documented HTTP operations. Parsed OpenAPI JSON and Compose and CI YAML locally                                                                                     |

### Repeat startup and dependency checks

- Repeated `npm run db:local` and `npm run dev` with the existing services active. Both commands exited successfully. The PostgreSQL process and data directory stayed in place, and the health response through the web proxy was OK.
- The launcher detects a missing API or web server and starts only the missing service. Tests exercise both absent, either absent, both present, a port conflict and an unhealthy API. The live check reused the active database.
- Updated Nodemailer and esbuild. Scoped overrides for `@prisma/config@6.19.3` select deepmerge-ts 8.0.2 and effect 3.22.6. Revisit the overrides when updating Prisma. The lockfile passed an isolated npm ci dry run. npm audit reported zero vulnerabilities at verification time.
- Rechecked lint, type checking, production builds and 24 tests including PostgreSQL transactions and real Mailpit delivery.

</details>

## Boundaries

- Docker and alternative container runtimes were unavailable. The Dockerfiles and Compose stack have not been built or started here. GitHub Actions has not run remotely.
- Google OAuth routes are conditional on server credentials. A local mock exercised state validation, verified email checks and repeat sign-in. No live Google sign-in was attempted because provider credentials were unavailable.
- Test coverage is workflow-based. It does not certify every chart interaction, admin control, database recovery procedure, browser engine or production load. Read the README for model and deployment limits.
- Initial browser smoke runs used the development database and left local test accounts and simulated transactions. The final browser configuration and integration harness use the separate test database. The source archive excludes both databases, local mail, dependencies and all private environment files.

## Earlier development page recovery

Chrome reproduced HTTP 504 responses for four optimized JavaScript modules on port 5173 even though the API health check passed. The Vite cache now lives under the ignored .data/vite/web directory outside node_modules. The launcher checks the entry module and direct optimized dependencies. The HTML includes a startup status and a reload link. Verified the landing page, guest dashboard, live market and terminal reload on the development URL. Lint, type checking, production builds, 16 unit tests and all four browser tests passed after the fix.
