import { test, expect, vi } from "vitest";
import { randomUUID } from "node:crypto";
import request from "supertest";

// No credentials or provider network access are needed for the callback lifecycle.
const payload = {
  email: randomUUID() + "@example.test",
  email_verified: true,
  sub: randomUUID(),
  name: "Test Identity",
};
vi.mock("google-auth-library", () => ({
  OAuth2Client: class {
    generateAuthUrl({ state }: { state: string }) {
      return "https://provider.invalid/?state=" + state;
    }
    getToken() {
      return { tokens: { id_token: "mocked" } };
    }
    verifyIdToken() {
      return { getPayload: () => payload };
    }
  },
}));
test("mock provider callback requires state and verified email and reuses the wallet", async () => {
  vi.stubEnv("GOOGLE_CLIENT_ID", "test");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "test");
  try {
    const { app } = await import("../../apps/api/src/app");
    const a = request.agent(app),
      base = "/api/v1/auth/google";
    const start = async () =>
      new URL(
        (await a.get(base).expect(302)).headers.location,
      ).searchParams.get("state")!;
    const finish = (state: string) =>
      a.get(base + "/callback").query({ state, code: "test" });
    await finish("wrong").expect(400);
    payload.email_verified = false;
    await finish(await start()).expect(400);
    payload.email_verified = true;
    const state = await start();
    await finish(state).expect(302);
    await finish(state).expect(400);
    const me = (await a.get("/api/v1/auth/me").expect(200)).body;
    expect(me.verified).toBe(true);
    await finish(await start()).expect(302);
    expect((await a.get("/api/v1/auth/me")).body.id).toBe(me.id);
    expect((await a.get("/api/v1/runs")).body).toHaveLength(1);
  } finally {
    vi.unstubAllEnvs();
  }
});
