import { test, expect } from "@playwright/test";
test.use({ trace: "off" });
test("Mailpit verification and single-use password recovery links", async ({
  page,
  request,
  baseURL,
}) => {
  const inbox = "http://127.0.0.1:8025/api/v1";
  const available = await request.get(inbox + "/messages").catch(() => null);
  test.skip(!available?.ok(), "Local Mailpit is not running");
  const address = "qa-mail-" + Date.now() + "@example.test";
  const headers = { Origin: baseURL!, "X-TradeX": "1" };
  const post = (path: string, data: any) =>
    page.request.post("/api/v1/auth/" + path, { headers, data });
  async function link() {
    await expect
      .poll(async () => {
        const list = await (await request.get(inbox + "/messages")).json();
        return list.messages.some((m: any) => m.To[0].Address === address);
      })
      .toBe(true);
    const list = await (await request.get(inbox + "/messages")).json();
    const latest = list.messages.find((m: any) => m.To[0].Address === address);
    const body = await (
      await request.get(inbox + "/message/" + latest.ID)
    ).json();
    return body.Text.trim();
  }
  const password = "NewPaperPass!";
  expect(
    (
      await post("register", {
        name: "Mail tester",
        email: address,
        password,
        confirm: password,
        terms: true,
      })
    ).status(),
  ).toBe(201);
  await page.goto(await link());
  await page.getByRole("button", { name: "Verify your email" }).click();
  await expect(page.getByText("Email verified.")).toBeVisible();
  await post("forgot-password", { email: address });
  const reset = await link();
  await page.goto(reset);
  await page.getByLabel("Password", { exact: true }).fill("Replaced1234!");
  await page.getByLabel("Confirm password").fill("Replaced1234!");
  await page.getByRole("button", { name: "Set a new password" }).click();
  await expect(page.getByText(/Password reset\./)).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");
  expect((await page.request.get("/api/v1/auth/me")).status()).toBe(401);
  expect(
    (
      await post("reset-password", { password, token: reset.split("#")[1] })
    ).status(),
  ).toBe(400);
});
