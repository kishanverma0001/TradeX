import { expect, test, vi } from "vitest";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { app } from "../../apps/api/src/app";
import { env } from "../../apps/api/src/config";
const sent = vi.hoisted(() => vi.fn().mockResolvedValue({}));
vi.mock("nodemailer", () => ({ createTransport: () => ({ sendMail: sent }) }));
const headers = { Origin: env.APP_ORIGIN, "X-TradeX": "1" };
const base = "/api/v1/auth";
test("resend, session management, password rotation and account recovery", async () => {
  const a = request.agent(app),
    b = request.agent(app);
  const email = randomUUID() + "@example.test",
    password = "Trading12345!";
  await a
    .post(base + "/register")
    .set(headers)
    .send({
      email,
      password,
      name: "QA Sessions",
      terms: true,
      confirm: password,
    })
    .expect(201);
  await a
    .post(base + "/resend")
    .set(headers)
    .expect(200);
  expect(sent).toHaveBeenCalledTimes(2);
  const login = () =>
    b
      .post(base + "/login")
      .set(headers)
      .send({ email, password });
  await login().expect(200);
  const { body: list } = await a.get(base + "/sessions").expect(200);
  expect(list.sessions).toHaveLength(2);
  const target = list.sessions.find((s: any) => s.id !== list.current);
  await a
    .delete(base + "/sessions/" + target.id)
    .set(headers)
    .expect(200);
  await b.get(base + "/me").expect(401);
  await login().expect(200);
  await a
    .post(base + "/forgot-password")
    .set(headers)
    .send({ email })
    .expect(200);
  const token = sent.mock.calls.at(-1)![0].text.split("#")[1];
  await a
    .post(base + "/change-password")
    .set(headers)
    .send({ current: password, password: "NewTrading12345!" })
    .expect(200);
  await b.get(base + "/me").expect(401);
  await a.get(base + "/me").expect(200);
  await a
    .post(base + "/reset-password")
    .set(headers)
    .send({ token, password })
    .expect(400);
  await login().expect(401);
  await b
    .post(base + "/login")
    .set(headers)
    .send({ email, password: "NewTrading12345!" })
    .expect(200);
});
test("only one simultaneous password change can commit", async () => {
  const a = request.agent(app);
  const email = randomUUID() + "@example.test",
    password = "OneCurrentPass!";
  await a
    .post(base + "/register")
    .set(headers)
    .send({ email, password, confirm: password, terms: true, name: "QA Race" })
    .expect(201);
  const next = ["FirstChoice123!", "SecondChoice456!"];
  const changes = await Promise.all(
    next.map((value) =>
      a
        .post(base + "/change-password")
        .set(headers)
        .send({ current: password, password: value }),
    ),
  );
  expect(changes.filter((r) => r.status === 200)).toHaveLength(1);
  const winner = changes.findIndex((r) => r.status === 200);
  expect([400, 409]).toContain(changes[1 - winner].status);
  for (const [i, password] of next.entries()) {
    await request(app)
      .post(base + "/login")
      .set(headers)
      .send({ email, password })
      .expect(i === winner ? 200 : 401);
  }
});
