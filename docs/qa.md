# TradeX quality assurance review

20 December 2026 · Local macOS · Node 22.20 · PostgreSQL · Chrome

**57 automated tests passed after fixes and reruns.** No local test remains failing. See the coverage limits below for checks still outstanding.

## What was tested

| Area                                   | Verification                                                                                                                | Outcome                                            |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Static analysis and production bundles | Prettier, ESLint, strict TypeScript, Prisma validation, Vite frontend and esbuild API                                       | Passed                                             |
| Financial and simulation units         | Fees, cost allocation, partial exits, exact price boundaries, aggregation, indicators, risk, drawdown, matching and startup | 25 passed                                          |
| API and database integration           | Real PostgreSQL, Supertest, two Socket.IO clients, concurrent writes, access checks and recovery                            | 19 passed                                          |
| Documented HTTP operations             | [Route-by-route evidence](qa-http.md) from 373 requests across 88 operations                                                | 88 successful paths, zero unexpected 5xx           |
| Browser workflows                      | Authentication, previews, settings, trading, exports, replay, journal, failed requests and recovery                         | 10 passed                                          |
| Visual and control checks              | Three browser widths, links, dialogs, console, role-specific workflows and form checks                                      | 3 passed across the route sweep and control reruns |

## Failures investigated and changes made

| Initial observation                                                                                                                   | Resolution                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An all-loss history reported a best exit of zero. All wins caused the inverse problem.                                                | Compute extrema across actual exits and show a dash if there are none.                                                                                                                                                        |
| A simulated position bought at ₹100 could miss a 12% target at exactly ₹112.                                                          | Compare the percentage change from integer paise. Execution remains at the next available open.                                                                                                                               |
| An existing limit buy could fill after the instrument was disabled.                                                                   | Coordinate purchases with stock status changes. Cancel resting buys on the next matching cycle and release the reservation. If the run is paused, the order can still be cancelled manually. Existing holders can still sell. |
| The ticket used the limit or stop level as its estimate even when the order would fill immediately at a better or different quote.    | Reuse the engine eligibility and fee functions. Test the displayed cost against the wallet and CSV after execution.                                                                                                           |
| Reloading saved backtests could scramble CSV columns.                                                                                 | Select each field in header order. Download and check the resulting trade row in Chrome.                                                                                                                                      |
| Editing a deleted journal entry returned success. Missing admin records produced a server error.                                      | Return 404 for absent records and 422 for invalid references. Keep mutations scoped to their owner.                                                                                                                           |
| Unavailable analytics or candles could leave a perpetual loading state. Journal detail fetch failures could escape the click handler. | Provide retry panels and handle detail failures. Simulate interrupted requests and restore access before retrying.                                                                                                            |
| Profile notification changes appeared to revert while saving.                                                                         | Show the pending choice immediately, disable repeat changes and reconcile with the persisted value.                                                                                                                           |
| Password changes were validated before the write and could race.                                                                      | Require the original password record and active session at write time. Two concurrent changes produced exactly one committed update.                                                                                          |

Other changes isolate form state between authentication routes, refresh journal data after socket fills and reconnects, and include an opening order event for automatic square-offs.

## Money and data checks

The development database was examined in one read-only repeatable-read transaction. Application tests ran against a separate database ending in `_test`. No development balances were rewritten. The check counted 24 runs, 24 wallets, 10 orders, 10 trades, 34 ledger postings and 337,500 recorded bars across 18 completed datasets. Both migrations were current. All eight mismatch counts were zero. Checks covered opening credits and cash sums, costs and realised P&L, marked equity, cash reservations, shares and reserved quantities, fill and ledger relationships, recording completeness, candle ticks and OHLC bounds.

| Controlled settlement at 5 basis points | Cash remaining | Quantity | Cumulative realised P&L |
| --------------------------------------- | -------------: | -------: | ----------------------: |
| Buy 10 at ₹100                          |   ₹9,98,999.50 |       10 |                   ₹0.00 |
| Sell 4 at ₹110                          |   ₹9,99,439.28 |        6 |                  ₹39.58 |
| Sell 6 at ₹90                           |   ₹9,99,979.01 |        0 |                 −₹20.99 |

The suite checks duplicate requests with the same idempotency key, reuse of a key with a different quantity, cancellation versus matching, overselling, expiry, intraday liquidation, reservation release and rollback. Unit checks include 99 multi-lot settlement sequences, all six supported candle intervals, six indicators and decimal risk-sizing boundaries.

## Access and live updates

Every private operation was called without a session. Every admin route was checked with a non-admin session. Ownership tests cover runs, orders, market views, journal records, strategies and watchlists. Tests exercise registration, email verification, password recovery, password rotation, revoked sessions, expired sessions and account suspension. Mailpit receives test emails locally. Google redirect and callback handling use a mock provider.

A private socket stream was checked against all 50 current prices in the committed snapshot. A second user could neither subscribe to the first user's run nor receive its candles. Disconnect, advance, reconnect, fetch the current snapshot and advance again passed. Logout disconnected the matching socket. A queued tick may already be included in the reconnect snapshot. The test now waits for the next higher sequence.

## Test observations

The initial route checker treated the chart license as an application route. It now fetches the file and checks its content. The browser tests wait for navigation and modal dismissal before typing, use the rupee-denominated stop label and the scenario combobox, and keep simulated network interruptions active until the retry UI appears. These changes correct test assumptions.

Vite reported a WebSocket connection reset while Chrome left a workspace page between viewport passes. The subsequent session connected successfully. The route pass had no browser console errors, uncaught exceptions, failed HTTP responses or document overflow. The reset is an intermittent server-side log observation. The reconnect check does not rule out transient network failures. Vite also removed two third-party Zod annotation comments during bundling.

## Scope and limits

The browser checks cover the six public routes and 21 workspace routes defined in the application, including the admin panel. Internal link targets and visible button names are checked. Interaction coverage is workflow-based. The tests do not exhaust every repeated row action, optional form value, attachment, touch gesture, browser engine or financial input. A successful HTTP response does not establish correctness for every payload or prove all authorization combinations.

Live Google sign-in, production email delivery, physical phones, Safari, Firefox, production concurrency and long-running stream recovery remain unverified. Docker was unavailable and hosted CI was not run. The simulation uses fictional instruments and full fills. No real orders were placed. Test accounts, artificial trades and fixtures remain in the disposable test database.

## Repeat locally

Use the [setup and test commands](../README.md#api-and-tests). Run the browser suites sequentially because they use the same test ports. `npm run db:verify` reads the configured application database. `npm run test:integration` writes a sanitized status log to `.data/api-qa.log`. `npm run test:visual` stores local screenshots under `.data/review/`. Keep admin captures private.
