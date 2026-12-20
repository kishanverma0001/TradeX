import { afterEach, expect, test, vi } from "vitest";
import { missingServices } from "../../scripts/services";

const web = "http://localhost:5173";
const api = "http://127.0.0.1:4100";
const service = (status = 200) =>
  Response.json(
    { status: "ok" },
    {
      status,
      headers: { "X-TradeX-Service": "api" },
    },
  );
const page = () =>
  new Response(
    '<meta name="application-name" content="TradeX" /><script type="module" src="/@vite/client"></script><script type="module" src="/src/main.tsx"></script>',
  );
const script = (text: string) =>
  new Response(text, { headers: { "content-type": "text/javascript" } });
const dep = "/@fs/project/.data/vite/web/deps/react-dom_client.js?v=123";
const main = () => script(`import ReactDOM from "${dep}";`);
const offline = new TypeError("fetch failed", {
  cause: { code: "ECONNREFUSED" },
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test.each([
  [false, false, ["api", "web"]],
  [true, false, ["web"]],
  [false, true, ["api"]],
  [true, true, []],
] as const)(
  "starts only missing services (API %s, web %s)",
  async (apiUp, webUp, expected) => {
    vi.stubGlobal("fetch", async (url: string) => {
      if (url === web && webUp) return page();
      if (url === web + "/src/main.tsx" && webUp) return main();
      if (url === web + dep && webUp) return script("export default {}");
      if (url === api + "/api/v1/health" && apiUp) return service();
      throw offline;
    });
    await expect(missingServices(web, api)).resolves.toEqual(expected);
  },
);

test("rejects a blank Vite page even when the HTML and API are healthy", async () => {
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === web) return page();
    if (url === web + "/src/main.tsx") return main();
    if (url === web + dep)
      return new Response(null, {
        status: 504,
        statusText: "Outdated Optimize Dep",
      });
    return service();
  });
  await expect(missingServices(web, api)).rejects.toThrow("HTTP 504");
});

test("doesn't reuse an unrelated web server", async () => {
  vi.stubGlobal("fetch", async (url: string) =>
    url === web ? new Response("Other app") : service(),
  );
  await expect(missingServices(web, api)).rejects.toThrow("Port 5173");
});

test("reports an unhealthy TradeX database instead of spawning another API", async () => {
  vi.stubGlobal("fetch", async (url: string) =>
    url === web
      ? page()
      : url.startsWith(web)
        ? script("export default {}")
        : service(500),
  );
  await expect(missingServices(web, api)).rejects.toThrow(
    "database check failed",
  );
});
