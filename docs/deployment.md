# Local operation, deployment and recovery

## Local development

Use Node 22.13 or newer and npm. Copy the template to an ignored environment file. The supplied PostgreSQL login is for the local helper only. Keep its terminal running.

```sh
cp -n .env.example .env
npm install
npm run db:local
```

In a second terminal run the following commands.

```sh
npm run db:migrate
npm run db:seed
npm run dev
```

The PostgreSQL helper uses port 55432 under .data/postgres and creates tradex and tradex_test. To use an existing PostgreSQL service, create a development database and a separate test database, configure DATABASE_URL and TEST_DATABASE_URL, and omit db:local. The test database name must end in _test. The integration command appends that suffix when missing.

### Repeat starts and port conflicts

- After initial setup, start the database with `npm run db:local` and the app with `npm run dev`. An “already running” message means the command finished successfully and the original process is still serving requests.
- The database command checks the running server's data directory before reusing it. Leave `postmaster.pid` in place. PostgreSQL manages that file.
- The development launcher checks the API on port 4100 and the web app on 5173. It starts only missing services. If a listener belongs to another app, the launcher reports the conflict and leaves the listener alone.
- Check [database readiness through the web proxy](http://localhost:5173/api/v1/health). A healthy response contains `{"status":"ok"}`. On macOS, identify listeners with `lsof -nP -iTCP:5173 -iTCP:4100 -iTCP:55432 -sTCP:LISTEN`. Use Ctrl+C in the original terminals to shut down the app and then PostgreSQL.

Use [TradeX](http://localhost:5173) with the literal localhost hostname. The API listens on 4100. Run Mailpit on loopback at port 1025 with its [local inbox](http://127.0.0.1:8025) for signup verification and recovery. If Docker is installed, `docker compose up -d mailpit` starts just the mail service. The guest flow works without SMTP.

## Compose

Stop competing services on 5173, 55432, 1025 and 8025 before starting the local Compose stack.

```sh
docker compose up --build
docker compose ps
curl -f http://localhost:5173/api/v1/health
docker compose logs api
docker compose down
```

The API migrates and seeds the PostgreSQL volume on startup. Seeding generates 337,500 candles for 16 replay recordings and two research datasets on first use. The web container serves Vite output through Nginx and forwards HTTP and WebSockets. Compose mounts a named volume. Avoid deleting it unless it is disposable.

## Configuration

| Variable                               | Meaning                                                                                                               |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| DATABASE_URL                           | Server and Prisma PostgreSQL URL                                                                                      |
| TEST_DATABASE_URL                      | Optional separate test URL ending in _test                                                                            |
| APP_ORIGIN                             | Exact browser origin, with no trailing slash                                                                          |
| PORT                                   | API listening port, normally 4100. API_HOST defaults to loopback                                                      |
| COOKIE_SECURE                          | Use true for HTTPS. HTTP loopback uses false                                                                          |
| TRUST_PROXY                            | Use 1 only behind one trusted proxy that overwrites forwarded headers                                                 |
| SMTP_HOST, SMTP_PORT, MAIL_FROM        | Mailpit SMTP host, port and sender                                                                                    |
| ADMIN_EMAIL                            | Lowercase email eligible for promotion on verified email ownership. Set before verification and leave empty if unused |
| GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET | Optional web OAuth client. Configure the callback at APP_ORIGIN followed by /api/v1/auth/google/callback              |
| FEE_BPS                                | Five whole-number components in brokerage, STT, GST, stamp and other order. Each run snapshots its rates              |
| POSTGRES_PASSWORD                      | Local Compose password. Use a URL-safe replacement when creating a new volume                                         |

## Production preparation

Build with `npm run build`. Serve apps/web/dist behind HTTPS and run `npm start` with a separate database. Apply migrations and seeds before launching the API. Set COOKIE_SECURE=true and APP_ORIGIN to the final HTTPS origin. Configure a private SMTP relay for delivery. Keep the test inbox isolated. Replace all local credentials with managed secrets and keep the API and database off the public network. Configure one proxy hop only when appropriate. Monitor latency, errors and the outbox. Verify all settings, restore a backup in staging and test OAuth and email delivery before public use. No external deployment has been performed.

## Backup and restore

Use a matching PostgreSQL client and protected PostgreSQL connection configuration. The examples use the local helper. Store backups outside the repository with restricted permissions. A database archive contains private journal and account data.

```sh
umask 077
pg_dump -h 127.0.0.1 -p 55432 -U tradex -Fc -f "$HOME/tradex.dump" tradex
createdb -h 127.0.0.1 -p 55432 -U tradex tradex_restore
pg_restore -h 127.0.0.1 -p 55432 -U tradex --exit-on-error --no-owner -d tradex_restore "$HOME/tradex.dump"
```

Reconcile wallet balances, ledger entries, holdings and trade counts before any cutover. Test a restoration into a fresh database to protect the source.
