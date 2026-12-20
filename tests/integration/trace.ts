import { channel } from "node:diagnostics_channel";
import type { IncomingMessage, ServerResponse } from "node:http";
import { appendFileSync, readFileSync } from "node:fs";
import { afterAll } from "vitest";

// Only retain the documented operation and status, never request data, IDs or cookies.
const { paths } = JSON.parse(
  readFileSync("apps/web/public/openapi.json", "utf8"),
);
const routes = Object.keys(paths)
  .sort((a, b) => Number(a.includes("{")) - Number(b.includes("{")))
  .map((path) => ({
    path,
    re: new RegExp("^" + path.replace(/\{\w+\}/g, "[^/]+") + "$"),
  }));
const channelHTTP = channel("http.server.response.finish");
function record(message: unknown) {
  const file = process.env.TRADEX_HTTP_RESULTS;
  if (!file) return;
  const { request, response } = message as {
    request: IncomingMessage & { originalUrl?: string };
    response: ServerResponse;
  };
  const url = (request.originalUrl ?? request.url ?? "").split("?")[0];
  if (!url.startsWith("/api/v1/")) return;
  const template = routes.find(({ re }) => re.test(url.slice(7)))?.path;
  if (template)
    appendFileSync(
      file,
      request.method + " " + template + " " + response.statusCode + "\n",
    );
}
channelHTTP.subscribe(record);
afterAll(() => {
  channelHTTP.unsubscribe(record);
});
