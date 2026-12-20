import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
import "dotenv/config";
const target = new URL(
  process.env.TEST_DATABASE_URL || process.env.DATABASE_URL!,
);
if (!target.pathname.endsWith("_test")) target.pathname += "_test";
const origin = "http://localhost:5184";
export default defineConfig({
  testDir: "tests/e2e",
  webServer: [
    {
      command:
        "npm run db:migrate && npm run db:seed && node apps/api/dist/server.js",
      url: "http://127.0.0.1:4114/api/v1/health",
      env: {
        DATABASE_URL: target.href,
        APP_ORIGIN: origin,
        PORT: "4114",
        API_HOST: "127.0.0.1",
        COOKIE_SECURE: "false",
        NODE_ENV: "production",
        ADMIN_EMAIL: "",
      },
      timeout: 180000,
    },
    {
      command: "npm exec -- vite preview apps/web --port 5184 --strictPort",
      url: origin,
      env: { PORT: "4114" },
    },
  ],
  workers: 1,
  timeout: 120000,
  expect: { timeout: 10000 },
  use: {
    baseURL: origin,
    channel: existsSync("/Applications/Google Chrome.app")
      ? "chrome"
      : undefined,
    trace: "retain-on-failure",
    viewport: { width: 1440, height: 960 },
  },
});
