import { test, expect } from "vitest";
import { createServer } from "node:http";
import { io, type Socket } from "socket.io-client";
import request from "supertest";
import { app } from "../../apps/api/src/app";
import { env } from "../../apps/api/src/config";
import { live } from "../../apps/api/src/sockets";
const headers = { Origin: env.APP_ORIGIN, "X-TradeX": "1" };
async function guest() {
  const agent = request.agent(app);
  const login = await agent.post("/api/v1/auth/guest").set(headers).expect(201);
  const cookie = login.headers["set-cookie"][0].split(";")[0];
  const run = (await agent.get("/api/v1/runs").expect(200)).body[0].id;
  const base = "/api/v1/runs/" + run;
  const step = (action = "step") =>
    agent
      .post(base + "/control")
      .set(headers)
      .send({ action })
      .expect(200);
  await step("pause");
  return { run, cookie, base, agent, step };
}
function event(socket: Socket, name: string, afterSeq?: number) {
  return new Promise<any>((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(Error("Timed out waiting for " + name)),
      10000,
    );
    // A committed outbox event can arrive after reconnect but already be in the snapshot.
    const accept = (value: any) => {
      if (afterSeq !== undefined && value.seq <= afterSeq) return;
      socket.off(name, accept);
      clearTimeout(timeout);
      resolve(value);
    };
    socket.on(name, accept);
  });
}
test("private candle stream matches committed quotes, catches up on reconnect and closes on logout", async () => {
  const a = await guest(),
    b = await guest();
  const server = createServer(app),
    hub = live(server);
  const clients: Socket[] = [];
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  function client(cookie: string, run: string) {
    const c = io(url, {
      auth: { run },
      extraHeaders: { Origin: env.APP_ORIGIN, Cookie: cookie },
      transports: ["websocket"],
      reconnection: false,
      forceNew: true,
      autoConnect: false,
    });
    clients.push(c);
    return c;
  }
  try {
    const foreign = client(b.cookie, a.run);
    const denied = event(foreign, "connect_error");
    foreign.connect();
    expect((await denied).message).toBe("Unauthorized");
    const s = client(a.cookie, a.run),
      second = client(b.cookie, b.run);
    const joined = Promise.all([event(s, "connect"), event(second, "connect")]);
    s.connect();
    second.connect();
    await joined;
    const received: string[] = [];
    second.on("candle:update", (e) => received.push(e.runId));
    const next = event(s, "candle:update");
    await a.step();
    const tick = await next;
    expect(tick.runId).toBe(a.run);
    expect(tick.data).toHaveLength(50);
    const snapshot = async () =>
      (await a.agent.get(a.base + "/snapshot").expect(200)).body;
    const state = await snapshot();
    expect(state.run.seq).toBe(tick.seq);
    for (const bar of tick.data)
      expect(bar.close).toBe(
        state.stocks.find((v: any) => v.id === bar.stockId).close,
      );
    s.disconnect();
    await a.step();
    const returned = event(s, "connect");
    s.connect();
    await returned;
    const after = await snapshot();
    expect(after.run.seq).toBe(tick.seq + 1);
    const resumed = event(s, "candle:update", after.run.seq);
    await a.step();
    expect((await resumed).seq).toBe(after.run.seq + 1);
    expect(received).toEqual([]);
    const ended = event(s, "disconnect");
    await a.agent.post("/api/v1/auth/logout").set(headers).expect(200);
    expect(await ended).toBe("io server disconnect");
    expect(second.connected).toBe(true);
  } finally {
    for (const s of clients) s.disconnect();
    await hub.close();
  }
}, 45000);
