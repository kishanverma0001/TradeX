# Recorded HTTP operation coverage

The 20 December 2026 integration run recorded a successful response for every documented operation. Each cell lists an HTTP status and its observed count. Rejection columns include checks for absent sessions, invalid input, cross-account requests and conflicts. The Google redirects used a mock provider. A success here establishes reachability for the tested inputs. Assertions about the response bodies and side effects vary by test.

| Method | Route                                | Success or redirect | Rejection                          |
| ------ | ------------------------------------ | ------------------- | ---------------------------------- |
| GET    | `/admin/audit-logs`                  | 200 × 2             | 401 × 1, 403 × 1                   |
| POST   | `/admin/challenges`                  | 200 × 1             | 401 × 1, 403 × 1                   |
| PATCH  | `/admin/challenges/{id}`             | 200 × 1             | 401 × 1, 403 × 1                   |
| GET    | `/admin/dashboard`                   | 200 × 1             | 401 × 1, 403 × 2                   |
| POST   | `/admin/market-events`               | 200 × 1             | 401 × 1, 403 × 1, 422 × 1          |
| POST   | `/admin/scenarios`                   | 200 × 1             | 401 × 1, 403 × 1                   |
| PATCH  | `/admin/stocks/{id}`                 | 200 × 1             | 401 × 1, 403 × 1                   |
| GET    | `/admin/users`                       | 200 × 1             | 401 × 1, 403 × 1                   |
| PATCH  | `/admin/users/{id}/status`           | 200 × 2             | 401 × 1, 403 × 1, 404 × 1          |
| GET    | `/alerts`                            | 200 × 1             | 401 × 1                            |
| POST   | `/alerts`                            | 200 × 3             | 401 × 1                            |
| DELETE | `/alerts/{id}`                       | 200 × 1             | 401 × 1                            |
| POST   | `/auth/change-password`              | 200 × 2             | 401 × 1, 409 × 1                   |
| POST   | `/auth/forgot-password`              | 200 × 1             | —                                  |
| GET    | `/auth/google`                       | 302 × 3             | —                                  |
| GET    | `/auth/google/callback`              | 302 × 2             | 400 × 3                            |
| POST   | `/auth/guest`                        | 201 × 23            | —                                  |
| POST   | `/auth/login`                        | 200 × 6             | 401 × 2                            |
| POST   | `/auth/logout`                       | 200 × 2             | 401 × 1                            |
| GET    | `/auth/me`                           | 200 × 18            | 401 × 7                            |
| GET    | `/auth/options`                      | 200 × 1             | —                                  |
| POST   | `/auth/register`                     | 201 × 3             | 403 × 1, 409 × 1                   |
| POST   | `/auth/resend`                       | 200 × 1             | 401 × 1                            |
| POST   | `/auth/reset-password`               | 200 × 1             | 400 × 2                            |
| GET    | `/auth/sessions`                     | 200 × 1             | 401 × 1                            |
| DELETE | `/auth/sessions/{id}`                | 200 × 1             | 401 × 1                            |
| POST   | `/auth/verify-email`                 | 200 × 1             | 400 × 1                            |
| GET    | `/backtests`                         | 200 × 1             | 401 × 1                            |
| POST   | `/backtests`                         | 201 × 1             | 400 × 1, 401 × 1                   |
| GET    | `/backtests/{id}`                    | 200 × 1             | 401 × 1                            |
| GET    | `/challenges`                        | 200 × 1             | 401 × 1                            |
| POST   | `/challenges/{id}/join`              | 201 × 1             | 401 × 1, 409 × 1                   |
| GET    | `/challenges/{id}/leaderboard`       | 200 × 1             | 401 × 1                            |
| GET    | `/datasets`                          | 200 × 1             | 401 × 1                            |
| GET    | `/health`                            | 200 × 1             | —                                  |
| GET    | `/journal`                           | 200 × 1             | 401 × 1                            |
| POST   | `/journal`                           | 201 × 3             | 400 × 1, 401 × 1, 422 × 2          |
| DELETE | `/journal/{id}`                      | 200 × 1             | 401 × 1, 404 × 1                   |
| GET    | `/journal/{id}`                      | 200 × 1             | 401 × 1, 404 × 1                   |
| PATCH  | `/journal/{id}`                      | 200 × 1             | 401 × 1, 404 × 1                   |
| GET    | `/markets/gainers`                   | 200 × 1             | 401 × 1, 404 × 1                   |
| GET    | `/markets/indices`                   | 200 × 1             | 401 × 1, 404 × 1                   |
| GET    | `/markets/losers`                    | 200 × 1             | 401 × 1, 404 × 1                   |
| GET    | `/markets/overview`                  | 200 × 1             | 401 × 1, 404 × 1                   |
| GET    | `/markets/sectors`                   | 200 × 1             | 401 × 1, 404 × 1                   |
| GET    | `/notifications`                     | 200 × 4             | 401 × 1                            |
| GET    | `/notifications/unread-count`        | 200 × 4             | 401 × 1                            |
| DELETE | `/notifications/{id}`                | 200 × 1             | 401 × 1                            |
| PATCH  | `/notifications/{id}/read`           | 200 × 3             | 401 × 1                            |
| GET    | `/preview`                           | 200 × 1             | —                                  |
| GET    | `/runs`                              | 200 × 16            | 401 × 1                            |
| POST   | `/runs`                              | 201 × 1             | 401 × 1                            |
| GET    | `/runs/{id}`                         | 200 × 1             | 401 × 1                            |
| GET    | `/runs/{id}/analytics`               | 200 × 1             | 401 × 1, 404 × 1                   |
| GET    | `/runs/{id}/analytics/calendar`      | 200 × 1             | 401 × 1, 404 × 1                   |
| GET    | `/runs/{id}/analytics/drawdown`      | 200 × 1             | 401 × 1, 404 × 1                   |
| GET    | `/runs/{id}/analytics/pnl`           | 200 × 1             | 401 × 1, 404 × 1                   |
| GET    | `/runs/{id}/candles`                 | 200 × 3             | 401 × 1, 404 × 1                   |
| POST   | `/runs/{id}/control`                 | 200 × 10            | 400 × 1, 401 × 1                   |
| GET    | `/runs/{id}/holdings`                | 200 × 1             | 401 × 1, 404 × 1                   |
| GET    | `/runs/{id}/orders`                  | 200 × 1             | 401 × 1, 404 × 1                   |
| POST   | `/runs/{id}/orders`                  | 201 × 16            | 400 × 1, 401 × 1, 409 × 2, 422 × 3 |
| POST   | `/runs/{id}/orders/preview`          | 200 × 1             | 401 × 1                            |
| GET    | `/runs/{id}/orders/{orderId}`        | 200 × 2             | 401 × 1, 404 × 1                   |
| POST   | `/runs/{id}/orders/{orderId}/cancel` | 200 × 2             | 401 × 1, 404 × 1, 409 × 2          |
| GET    | `/runs/{id}/performance`             | 200 × 1             | 401 × 1, 404 × 1                   |
| GET    | `/runs/{id}/portfolio`               | 200 × 1             | 401 × 1, 404 × 1                   |
| GET    | `/runs/{id}/positions`               | 200 × 1             | 401 × 1, 404 × 1                   |
| GET    | `/runs/{id}/snapshot`                | 200 × 16            | 401 × 1, 404 × 1                   |
| GET    | `/runs/{id}/trades`                  | 200 × 1             | 401 × 1, 404 × 1                   |
| GET    | `/runs/{id}/transactions`            | 200 × 2             | 401 × 1, 404 × 1                   |
| GET    | `/runs/{id}/wallet`                  | 200 × 6             | 401 × 1, 404 × 1                   |
| GET    | `/scenarios`                         | 200 × 1             | 401 × 1                            |
| GET    | `/stocks`                            | 200 × 1             | 401 × 1                            |
| GET    | `/stocks/search`                     | 200 × 1             | 401 × 1                            |
| GET    | `/stocks/{symbol}`                   | 200 × 2             | 401 × 1                            |
| GET    | `/strategies`                        | 200 × 3             | 401 × 1                            |
| POST   | `/strategies`                        | 201 × 1             | 400 × 1, 401 × 1                   |
| DELETE | `/strategies/{id}`                   | 200 × 1             | 401 × 1, 404 × 1                   |
| PATCH  | `/strategies/{id}`                   | 200 × 1             | 401 × 1, 404 × 1                   |
| PATCH  | `/users/preferences`                 | 200 × 1             | 401 × 1                            |
| GET    | `/users/profile`                     | 200 × 2             | 401 × 1                            |
| PATCH  | `/users/profile`                     | 200 × 1             | 401 × 1                            |
| GET    | `/watchlists`                        | 200 × 2             | 401 × 1                            |
| POST   | `/watchlists`                        | 201 × 1             | 401 × 1                            |
| PATCH  | `/watchlists/{id}`                   | 200 × 2             | 401 × 1, 404 × 1, 409 × 2          |
| POST   | `/watchlists/{id}/stocks`            | 200 × 1             | 401 × 1                            |
| DELETE | `/watchlists/{id}/stocks/{symbol}`   | 200 × 1             | 401 × 1                            |
