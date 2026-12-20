import { createServer } from "node:http";
import { app } from "./app";
import { env, log } from "./config";
const server = createServer(app);
import { live } from "./sockets";
live(server);
server.listen(env.PORT, process.env.API_HOST || "127.0.0.1", () =>
  log.info({ port: env.PORT }, "TradeX API"),
);
