import EmbeddedPostgres from "embedded-postgres";
import { existsSync, realpathSync } from "node:fs";
import { createConnection } from "node:net";
import { join, resolve } from "node:path";
const databaseDir = resolve(".data/postgres");
const port = 55432;
const db = new EmbeddedPostgres({
  databaseDir,
  user: "tradex",
  password: "local_simulation",
  port,
  persistent: true,
});

function listening() {
  return new Promise<boolean>((resolve, reject) => {
    const socket = createConnection({ port, host: "127.0.0.1" });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "ECONNREFUSED") resolve(false);
      else reject(error);
    });
  });
}

let startedHere = false;
async function start() {
  const reuse = await listening();
  if (reuse && !existsSync(join(databaseDir, "postmaster.pid"))) {
    throw new Error(
      `Port ${port} is in use outside this TradeX workspace. Check your PostgreSQL or Docker service.`,
    );
  }
  // Let PostgreSQL manage its own lock file, including after an unclean exit.
  if (!reuse) {
    if (!existsSync(join(databaseDir, "PG_VERSION"))) await db.initialise();
    await db.start();
    startedHere = true;
  }
  const client = db.getPgClient("postgres", "127.0.0.1");
  try {
    await client.connect();
    const { rows } = await client.query("SHOW data_directory");
    if (realpathSync(rows[0].data_directory) !== realpathSync(databaseDir)) {
      throw new Error(`Another PostgreSQL cluster is using port ${port}.`);
    }
    for (const name of ["tradex", "tradex_test"]) {
      const existing = await client.query(
        "SELECT 1 FROM pg_database WHERE datname = $1",
        [name],
      );
      if (!existing.rowCount)
        await client.query("CREATE DATABASE " + client.escapeIdentifier(name));
    }
  } finally {
    await client.end();
  }
  console.log(
    reuse
      ? `TradeX PostgreSQL is already running on localhost:${port}. You can continue with npm run dev.`
      : `TradeX PostgreSQL ready on localhost:${port}. Leave this terminal open.`,
  );
}

// embedded-postgres handles shutdown for the process that actually started it.
start().catch(async (error) => {
  console.error(
    error instanceof Error
      ? error.message
      : "PostgreSQL could not start. Check the server log above.",
  );
  process.exitCode = 1;
  if (startedHere) await db.stop();
});
