import "dotenv/config";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
const url = new URL(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL!);
if (!url.pathname.endsWith("_test")) url.pathname += "_test";
process.env.DATABASE_URL = url.href;
const report = resolve(".data/api-qa.log");
mkdirSync(".data", { recursive: true });
writeFileSync(report, "");
process.env.TRADEX_HTTP_RESULTS = report;
for (const args of [
  ["run", "db:migrate"],
  ["run", "db:seed"],
  [
    "exec",
    "--",
    "vitest",
    "run",
    "tests/integration",
    "--config",
    "vitest.integration.config.ts",
  ],
]) {
  execFileSync(process.platform === "win32" ? "npm.cmd" : "npm", args, {
    stdio: "inherit",
  });
}
const operations = Object.entries(
  JSON.parse(readFileSync("apps/web/public/openapi.json", "utf8")).paths,
).flatMap(([path, methods]) =>
  Object.keys(methods as object).map((m) => m.toUpperCase() + " " + path),
);
const lines = readFileSync(report, "utf8").trim().split("\n");
const passed = new Set(
  lines
    .filter((line) => / [23]\d\d$/.test(line))
    .map((line) => line.slice(0, -4)),
);
const missing = operations.filter((k) => !passed.has(k));
console.log(
  "Successful HTTP operations",
  operations.length - missing.length,
  "of",
  operations.length,
);
if (missing.length)
  throw Error("No successful response observed for " + missing.join(", "));
if (lines.some((line) => / 5\d\d$/.test(line)))
  throw Error("Unexpected 5xx response in integration suite");
