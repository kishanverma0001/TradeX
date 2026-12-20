import { expect, test } from "vitest";
import request from "supertest";
import { randomUUID, createHash } from "node:crypto";
import { db, env } from "../../apps/api/src/config";
import { app } from "../../apps/api/src/app";
const base = "/api/v1/auth",
  headers = { Origin: env.APP_ORIGIN, "X-TradeX": "1" };
test("registration, verification, sessions, recovery and one opening credit", async () => {
  const user = request.agent(app),
    email = randomUUID() + "@tradex.test",
    password = "InitialTestPass",
    data = {
      name: "Test Trader",
      email,
      password,
      confirm: password,
      terms: true,
    };
  await user
    .post(base + "/register")
    .send(data)
    .expect(403);
  await user
    .post(base + "/register")
    .set(headers)
    .send(data)
    .expect(201);
  await user
    .post(base + "/register")
    .set(headers)
    .send(data)
    .expect(409);
  const {
    body: { id },
  } = await user.get(base + "/me").expect(200);
  expect(
    await db.wallet.findMany({ where: { run: { userId: id } } }),
  ).toMatchObject([{ cash: 100000000n }]);
  await user
    .post(base + "/logout")
    .set(headers)
    .expect(200);
  await user.get(base + "/me").expect(401);
  await user
    .post(base + "/login")
    .set(headers)
    .send({ email: "  " + email.toUpperCase() + " ", password })
    .expect(200);
  expect(
    await db.ledger.count({ where: { wallet: { run: { userId: id } } } }),
  ).toBe(1);
  for (const purpose of ["verify", "reset"]) {
    const token = randomUUID().replaceAll("-", "").repeat(2);
    await db.token.create({
      data: {
        purpose,
        userId: id,
        digest: createHash("sha256").update(token).digest("hex"),
        expires: new Date(Date.now() + 5000),
      },
    });
    const path =
      base + (purpose === "verify" ? "/verify-email" : "/reset-password");
    await user
      .post(path)
      .set(headers)
      .send({ token, password: "ResetPassword!" })
      .expect(200);
    await user
      .post(path)
      .set(headers)
      .send({ token, password: "ResetPassword!" })
      .expect(400);
  }
  await user.get(base + "/me").expect(401);
  await user
    .post(base + "/login")
    .set(headers)
    .send({ email, password: "ResetPassword!" })
    .expect(200);
}, 30000);
test("two isolated demo users", async () => {
  const people = await Promise.all(
    [1, 2].map(async () => {
      const u = request.agent(app);
      await u
        .post(base + "/guest")
        .set(headers)
        .expect(201);
      return (await u.get(base + "/me")).body.id;
    }),
  );
  expect(people[0]).not.toBe(people[1]);
  const guest = request.agent(app);
  await guest
    .post(base + "/guest")
    .set(headers)
    .expect(201);
  const { body } = await guest.get(base + "/me").expect(200);
  await db.session.updateMany({
    where: { userId: body.id },
    data: { expires: new Date(0) },
  });
  await guest.get(base + "/me").expect(401);
});
