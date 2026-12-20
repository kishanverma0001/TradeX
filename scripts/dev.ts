import "dotenv/config";
import concurrently from "concurrently";
import { missingServices } from "./services";

const web = "http://localhost:5173";
const api = "http://127.0.0.1:" + (process.env.PORT || 4100);

async function start() {
  const missing = await missingServices(web, api);
  if (!missing.length) {
    console.log(`TradeX is already running. Open ${web}`);
    return;
  }
  if (missing.length === 1) {
    console.log(`Starting only the missing TradeX service (${missing[0]}).`);
  }
  const { result } = concurrently(
    missing.map((name) => ({ name, command: "npm run " + name })),
    { killOthersOn: ["failure", "success"] },
  );
  await result;
}

start().catch((error) => {
  if (error instanceof Error) console.error(error.message);
  process.exitCode = 1;
});
