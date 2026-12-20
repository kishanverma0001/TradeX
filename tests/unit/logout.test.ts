import { test, expect, vi, afterEach } from "vitest";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});
test("a late unauthorized refresh cannot override the logout destination", async () => {
  const replace = vi.fn();
  vi.stubGlobal("location", { pathname: "/app/market-replay", replace });
  let complete!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    complete = resolve;
  });
  vi.stubGlobal("fetch", async (url: string) =>
    url.endsWith("/logout") ? Response.json({ ok: true }) : pending,
  );
  const { api, cache, logout } =
    await import("../../apps/web/src/services/api");
  cache.setQueryData(["/auth/me"], { id: "guest" });
  const refresh = api("/runs");
  await logout();
  complete(Response.json({ error: "Session expired" }, { status: 401 }));
  await expect(refresh).rejects.toThrow("Session expired");
  expect(replace.mock.calls).toEqual([["/"]]);
  expect(cache.getQueryData(["/auth/me"])).toBeUndefined();
});
test("expired sessions still lead to login", async () => {
  const replace = vi.fn();
  vi.stubGlobal("location", { pathname: "/app/dashboard", replace });
  vi.stubGlobal("fetch", async () =>
    Response.json({ error: "Sign in" }, { status: 401 }),
  );
  const { api } = await import("../../apps/web/src/services/api");
  await expect(api("/runs")).rejects.toThrow("Sign in");
  expect(replace).toHaveBeenCalledWith("/login");
});
