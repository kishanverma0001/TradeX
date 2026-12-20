# Trading engine walkthrough

## From a seed to a screen

Every practice account owns a run. Its seed, clock, scenario, fee schedule and sequence live in PostgreSQL. Opening a dashboard fetches a snapshot. Socket.IO joins an authenticated room only after an ownership check. The simulation worker advances subscribed practice runs and runs with pending orders, open intraday positions or pending alerts. Idle practice sessions conserve resources. Competition time is server-controlled.

Normal practice starts with 66 generated minutes so there is a chart to inspect. Starting a pre-market session moves the clock to 09:00 IST. Its first regular bar starts at 09:15, counted as minute 0. Minute 364 ends before the 15:20 square-off. Minute 374 is the last tradable minute. Minute 375 closes the market at 15:30. One playback step represents one completed simulated minute. The educational calendar starts on 5 January 2026 and increments in calendar days. It does not use real exchange holidays.

### Price model

For each minute, the engine mixes the seed, day, minute and factor identifier into deterministic, approximately centred innovations. All symbols see one market shock. The next shock is shared within a sector. Each company has an individual volatility and shock. A seeded sentiment component lasts 35 minutes. A slower sinusoidal term contributes a trend. A term proportional to log(previous close / current price) pulls extreme prices toward the previous close.

```text
open  = roundToTick(previous × exp(event))
shock = noise × (0.0008 × market + 0.001 × sector + volatility × company)
close = roundToTick(open × exp(drift + trend + sentiment + reversion + shock))
```

The model clips prices to an illustrative ±20% circuit aligned inward to ₹0.05 ticks. High and low extend the range of open and close. Volume rises with simulated shock magnitude. This is an educational model with deliberately simple regimes. It is not fitted to exchange data. Index levels apply the equal-weight mean of constituent price relatives to a reference level.

For a longer interval the first open, largest high, smallest low, final close and summed volume become one bar. Buckets start at 09:15. The last hour can be shorter. Only the current prefix of a replay is queryable. Historical backtests and replay use different data. Indicators run on visible bars.

## Matching and settlement

1. The browser requests a preview with a symbol, side, product, quantity, type, optional price and sequence. The API validates the order against the owned run. Confirmation carries a UUID idempotency key and the reviewed price. A changed quote requires another review.
2. Inside one interactive Prisma transaction, a parameterized PostgreSQL row lock serializes writers to that run. A retry with the same intent retrieves the prior record. Reusing the key for a different intent returns a conflict.
3. The API reads the current persisted quote, checks freshness, trading hours, the circuit and the tick. It computes all cash and share requirements itself. Only owned, unreserved shares can be sold.
4. Market orders fill immediately. Limit buys qualify at or below the ceiling. Limit sells qualify at or above the floor. Sell stops qualify at or below the trigger, including a gap through the trigger. Each fill takes the current simulated close.
5. An open limit buy reserves the full limit value plus fees. An open sell reserves shares. Matching releases the reservation inside the same transaction before charging the actual fill. A less expensive fill leaves extra cash available. Cancellation takes the same lock. A unique order reference on the trade prevents a second execution.
6. The transaction writes the wallet, inventory, order state, immutable ledger, execution, fee breakdown, imported journal entry, notification, snapshot and outbox. The socket worker can see only committed rows. If a write fails the transaction rolls back. A business rejection can be recorded with no wallet change.
7. At 15:20 open intraday instructions expire and remaining intraday lots are sold. The 15:30 close expires remaining day orders. Delivery inventory stays in the same run for the next simulated day.

Administrative challenge closure locks registration, expires outstanding instructions and sells intraday inventory against each participant’s most recent published prices. It preserves delivery holdings and records the final equity without simulating the remaining candles.

## Why integer paise matter

The default illustrative fee is 5 basis points per fill. Brokerage, STT, GST, stamp and other components are configurable simulation inputs. Each is rounded half up to paise independently. The wallet and settlement code use BIGINT and JavaScript bigint. Floating point is used for synthetic returns, charting and ratios. The HTTP API serializes amounts as JSON numbers for the supported practice range.

The purchase adds both gross value and fees to the cost pool. A partial sale removes a rounded fraction of that pool proportional to shares sold. The final sale removes every residual paise. This avoids repeatedly rounding an average price.

| Event          |   Fee |          Cash | Cost left | Cumulative realised P&L |
| -------------- | ----: | ------------: | --------: | ----------------------: |
| Opening        |     — | ₹10,00,000.00 |        ₹0 |                      ₹0 |
| Buy 10 at ₹100 | ₹0.50 |  ₹9,98,999.50 | ₹1,000.50 |                      ₹0 |
| Sell 4 at ₹110 | ₹0.22 |  ₹9,99,439.28 |   ₹600.30 |                  ₹39.58 |
| Sell 6 at ₹90  | ₹0.27 |  ₹9,99,979.01 |        ₹0 |                 −₹20.99 |

The first sale allocates ₹400.20 of cost and nets ₹439.78. The final sale nets ₹539.73 against ₹600.30 of remaining cost. The second loss is ₹60.57.

For each run, available cash equals cash less reservations. Equity equals total cash plus the marked value of owned shares. The reservation remains part of equity. Realised profit plus market value less the remaining cost should equal equity less the opening grant. The unit suite checks this identity on multiple lots.

## Backtests and interpretation

Strategies evaluate only completed historical datasets. An indicator at index i uses the prefix ending at i. A signal is queued for the next open and adverse slippage is applied in basis points. A stop or target is evaluated on a close, with an exit at the next open. An unfilled final signal is discarded. Open inventory at the end is marked to the last close. The benchmark is the gross price return between the first open and final close.

Every sale counts as a closed trade, including partial exits. Expectancy averages net realised outcomes. Drawdown compares equity with the running peak including starting capital. The risk chart groups buys by their planned loss relative to opening capital, using the recorded stop. Missing stops form a separate group. The calendar groups realised P&L by simulated trading date. Undefined profit factors and reward ratios display a dash. These experiments measure behaviour inside a model. They cannot predict investment returns.
