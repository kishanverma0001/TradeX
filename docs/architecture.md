# Application architecture

```mermaid
flowchart LR
  Web[React and TypeScript] -->|HTTP JSON| Proxy[Vite or Nginx]
  Web <-->|Socket.IO| Proxy
  Proxy --> API[Express API]
  API --> Session[Session and role middleware]
  Session --> Domain[Run and order services]
  Domain --> Engine[Simulation, indicators and accounting]
  Domain --> Prisma[Prisma transactions]
  Prisma --> DB[(PostgreSQL)]
  Timer[Market worker] --> Domain
  DB --> Outbox[Committed outbox]
  Outbox --> Rooms[Private Socket.IO rooms]
  Rooms --> Proxy
  API --> Mail[Mailpit SMTP]
```

The root npm workspace shares domain calculations between the API, UI and tests. Only the backend chooses execution prices. UI estimates are informational. React Router handles navigation, React Hook Form handles credentials, TanStack Query caches server results and Zustand stores selections. Losing a connection shows an offline state. Reconnection fetches the owned snapshot before subsequent updates.

The development proxy keeps cookies and WebSocket handshakes on one browser origin. Express checks the configured origin and a custom header on writes. Password hashes use Argon2id. The cookie is HTTP-only and the database stores a digest of the session value. Reset tokens are single-use and hashed. Email links place tokens in URL fragments. Never publish the inbox or copy session cookies into logs.

A run is the consistency boundary. The matching and clock paths share a locking protocol. The scheduler, HTTP API and socket publisher share one Node process. Run a single API instance until a distributed scheduler and shared socket adapter are available. Redis is optional and unused. Recent operational logs are in memory. Financial records and critical admin audit entries are persistent.

For how the simulation and accounting interact, read [Trading engine](trading-engine.md). See [Database](database.md), [HTTP and socket API](api.md) and [Deployment](deployment.md).
