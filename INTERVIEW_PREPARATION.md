# TradeX · Interview preparation

## Three-minute recruiter walkthrough

Follow the [setup instructions](README.md#run-locally) before the interview. Keep the [QA evidence](docs/qa.md) in a second tab.

| Time      | Show                                                                         | Say                                                                                                                                                          |
| --------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0:00–0:25 | Choose **Explore Demo** and show the ₹10 lakh wallet.                        | “I built a paper market where learners can repeat a decision outside exchange hours. All companies and prices are simulated.”                                |
| 0:25–0:55 | Open the terminal, pause playback and inspect a candle.                      | “A seeded model combines market and sector movements with individual shocks. I can step forward one minute at a time.”                                       |
| 0:55–1:35 | Preview a one-share delivery market buy, point out the fee and confirm once. | “The API checks the reviewed price and available funds under a PostgreSQL lock. An idempotency key protects against duplicate orders if a response is lost.” |
| 1:35–2:10 | Show the fill, step a few minutes and compare cash with equity.              | “Cash reflects the purchase debit. Equity adds the current value of the position. Fees are included in acquisition cost.”                                    |
| 2:10–2:35 | Open Replay and step a recording.                                            | “The server only reveals candles through the current minute. Experiments have their own wallet.”                                                             |
| 2:35–3:00 | Switch to the QA report and highlight concurrent orders and rollback.        | “The local review recorded 57 passing tests. Orders currently fill in full at minute closes. I would extend this with liquidity and partial fills.”          |

For an offline walkthrough, identify these as recorded examples and show the [terminal](docs/screenshots/trading-terminal-1440.png), [order review](docs/screenshots/order-review-390.png) and [portfolio](docs/screenshots/dashboard-active.png).

## Résumé bullets

- Built a React and TypeScript paper-trading platform with a seeded Node.js simulation of 50 fictional equities across 12 sectors, eight market scenarios and private Socket.IO updates.
- Implemented PostgreSQL order matching with row locks, idempotency keys, BIGINT paise settlement and an immutable ledger. Verified concurrent submissions, partial exits, gap-triggered stops and transaction rollback.
- Developed 16 isolated replay recordings and five next-open backtesting strategies with configurable fees and slippage. Tested account recovery, trading and analytics workflows using Vitest, Supertest, Playwright and Mailpit.

## Interview questions

### 1. Why use a custom simulator?

It makes a reproducible market available outside exchange hours. I can run identical conditions through several scenarios, exercise rarely seen events like a gap through a stop and test without exchange credentials.

### 2. How can independent traders see consistent market conditions?

A market shock affects every company and a sector shock affects its peers. A seeded, symbol-specific term adds independent movement. Challenge participants share the seed, schedule, starting amount and fee rates. Practice sessions use independent seeds.

### 3. What stops two tabs spending the same money?

Both order paths lock the owned run in PostgreSQL before reading available cash. The second writer sees the first commit. The same protocol applies to cancellation and matching. Database checks enforce nonnegative inventory and reservations within balances. The lock serializes one run while other runs remain independent.

### 4. Why do you need an idempotency key as well as a lock?

A browser can time out after the server commits. Retrying with the same key returns the original order. The lock alone would serialize two legitimate-looking requests and could still fill twice. A unique trade per order gives a second invariant.

### 5. Why track cost instead of an average price?

Cost in paise preserves rounding across partial sales. Buying ten shares at ₹100 plus ₹0.50 creates a ₹1,000.50 cost pool. Selling four removes ₹400.20, leaving ₹600.30 on the remaining six. The final exit absorbs all rounding differences.
Four shares sold at ₹110 bring in ₹439.78 after ₹0.22 fees. Subtracting the ₹400.20 allocated cost from the earlier example gives ₹39.58 realised profit. Selling the final six at ₹90 with ₹0.27 fees loses ₹60.57. Total P&L is −₹20.99 and ending cash is ₹9,99,979.01. With no position left, that cash difference independently checks the result.

### 6. How do you avoid look-ahead bias?

The replay route limits rows by the current simulated minute before aggregating. Research uses a separate completed dataset. A rule sees the closing values only up to its evaluation candle. Any generated instruction waits for the following opening price.

### 7. What happens if publication fails after a fill?

The financial change and outbox record commit together. The publisher can retry. Clients refresh the authoritative snapshot on reconnect and ignore previously applied sequence numbers. Socket delivery itself has no exactly-once guarantee.

### 8. What would change at higher volume?

I would profile candle reads, materialize rolling OHLC summaries and partition historical data. I would separate clock and publisher workers using ownership leases, add a shared socket adapter and enforce distributed throttling before running multiple API replicas.

### 9. What is deliberately simplified?

One quote represents a completed simulated minute. Orders fill in full and no order book, partial liquidity, real exchange calendar, leverage, taxes or broker routing is modelled. The fee defaults and trading hours are educational assumptions.

### 10. Why represent money in paise?

One rupee is 100 paise. PostgreSQL BIGINT and JavaScript bigint let the engine add and subtract exact amounts. The model can use floating-point math to generate a price, but settlement starts with a tick-aligned integer quote. This separates approximate market modelling from exact accounting.

### 11. Where does rounding occur in fees?

A basis point is one ten-thousandth. For positive amounts the engine computes each component as `(gross × rate + 5000) / 10000` using integer division. Adding 5000 rounds half up. Rounding components independently can differ from applying their combined rate once, so a test should check each line and the total.

### 12. How do pending orders affect buying power?

An open limit buy reserves its required cash including fees. A pending sell reserves shares of the appropriate product. Later orders see the unreserved balance. Cancellation or expiry releases the reservation. A useful test places an unaffordable second order, cancels the first and retries with the released capacity.

### 13. Can a stop sell execute below its trigger?

Yes. Suppose the close moves from ₹101 to ₹96 through a ₹100 stop. The first qualifying close triggers a sale at ₹96. A ₹100 limit sell would require ₹100 or better. This difference matters when explaining why a stop cannot guarantee a maximum loss.

### 14. Why preview an order if the server checks it again?

Preview gives the user the current quote and cost without locking the account during human review. On submission the server compares the sequence and reviewed quote under the lock. A sequence lag above two increments or a changed expected price requires fresh review. Another tab may also have spent the available cash.

### 15. What happens at the end of a session?

Regular bars begin at 09:15 IST. The intraday closeout starts at minute 365, or 15:20. The session closes at minute 375, or 15:30. Delivery positions carry their acquisition cost across days. Testing both boundaries catches errors where the final bar permits an unintended intraday trade.

### 16. How do you build hourly candles?

Group minutes relative to the 09:15 start. Use the first open, greatest high, smallest low, last close and sum of volumes. A 375-minute day contains six complete hours and a final 15-minute bucket. Discarding that bucket would hide late price movements and volume.

### 17. Why use an exponential price update?

Multiplying a positive open by an exponential keeps the unrounded close positive. Drift, sentiment, trend, mean reversion and shocks add in log space. Tick rounding and circuit clipping then constrain executable prices. Those constraints affect the return distribution, which limits conclusions about real markets.

### 18. How is an index constructed?

Compute each constituent’s price relative to its reference price, average those ratios and scale by the index reference level. Equal weighting gives the same influence to equal percentage changes in low- and high-priced stocks. Simply summing raw prices would overweight expensive shares.

### 19. How do practice and replay stay separate?

A run identifies the wallet, inventory, orders and clock. Replay reads a saved price path while decisions belong to that run. To demonstrate isolation, record the practice balance, execute a replay trade and return to practice to compare balances. Keep practice paused to avoid unrelated price movement.

### 20. What makes a backtest sensitive to assumptions?

A signal observed at a close must wait for the next opening price, which can gap. Slippage changes that execution price and fees reduce proceeds. Compare the same strategy on the same history with different cost assumptions. Frequent turnover can erase a small gross advantage.

### 21. Why show drawdown alongside return?

Return compares the end with the beginning. Drawdown compares each marked equity value with its running peak. A path from ₹100 to ₹120 to ₹90 to ₹110 ends up 10% yet falls 25% from its peak. This illustrative path explains a risk that final return hides.

### 22. How does the risk calculator size a position?

Divide the capital at risk by the distance from entry to stop and round down to whole shares. Cap that quantity at what available capital can fund including fees. A ₹1,000 budget and ₹5 distance imply at most 200 shares before the affordability check. A gap can produce a larger actual loss.

### 23. How are authentication and authorization separated?

Argon2id verifies passwords. The browser receives an HTTP-only session cookie and the database stores a digest of the session token. A valid session establishes identity. Run ownership and admin role checks then decide access independently. Revoking the session invalidates later authenticated requests.

### 24. Why check the origin on writes?

A browser may attach cookies automatically. TradeX checks the configured origin and requires a custom X-TradeX header on writes. An ordinary cross-site form cannot supply that header. The API still validates the session and permissions because a non-browser client can send arbitrary headers.

### 25. How can you demonstrate account recovery locally?

Use Mailpit to receive the reset link for a registered test account. Complete the reset and attempt to reuse the link to check single use. The token travels in the URL fragment so the initial page request omits it. Mailpit exercises local delivery without establishing external inbox deliverability.

### 26. How do REST and Socket.IO cooperate?

REST supplies the initial snapshot and handles order commands. The server checks ownership before joining a run room. Socket events tell the browser about subsequent changes. After a disconnect the client can fetch current state again, avoiding reliance on every intermediate packet arriving.

### 27. Why use both Zustand and TanStack Query?

A selected instrument is a UI preference that multiple components can share. A wallet is server state that can change after matching or a command from a different tab. Zustand handles local selection while Query manages remote data and refreshes. Keeping balances out of a second editable store avoids competing values.

### 28. How do you test a transaction failure?

Exercise a failing settlement against PostgreSQL and inspect the account after rollback. A debit without inventory, an orphan trade or a published fill for a rolled-back transaction would violate atomicity. The integration suite complements arithmetic tests because pure functions cannot exercise database locking and rollback.

### 29. What does the database verifier add?

Run `npm run db:verify` to inspect persisted state in a read-only transaction. It checks balances, reservations, holdings, trade consistency, closing valuations and recordings. A passing snapshot is evidence for the rows present at that time. It cannot establish correctness of every future transition.

### 30. How would you defend the test coverage claim?

The [QA report](docs/qa.md) separates 25 unit, 19 integration, 10 browser and three visual or control tests. The [operation log](docs/qa-http.md) counts 373 requests across 88 HTTP operations. One successful path per operation leaves input combinations and failure cases to test separately. Google’s redirect was mocked and production throughput was never benchmarked.
