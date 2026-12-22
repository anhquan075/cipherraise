import { expect, test } from "@playwright/test";
import open from "../src/data/open-raise.json" with { type: "json" };

const beforeClose = (open.closesAt - 86_400) * 1000;

for (const width of [320, 390, 1440]) {
  test(`the home page invites visitors to the open raise at ${width}px`, async ({ page }) => {
    await page.clock.setFixedTime(beforeClose);
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    const join = page.locator(".hero-actions").getByRole("link", { name: "Join the open raise" });
    await expect(join).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await join.click();
    await expect(page).toHaveURL(`/raise/${open.launcher}`);
  });
}

test("the invitation goes away once the sale is over", async ({ page }) => {
  await page.clock.setFixedTime((open.closesAt + 60) * 1000);
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Wallet-free demo" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Join the open raise" })).toHaveCount(0);
});

test("the raise list leads with the open raise", async ({ page }) => {
  await page.goto("/");
  const list = page.locator("section", { has: page.getByRole("heading", { name: "Raises on BSC Testnet" }) });
  await list.scrollIntoViewIfNeeded();
  await expect(list.locator(".hair-row").first()).toContainText(open.name);
});

test("a visitor starts on an amount that counts toward the minimum crowd", async ({ page }) => {
  test.skip(Date.now() >= open.closesAt * 1000, "the recorded raise has closed");
  await page.goto(`/raise/${open.launcher}`);
  const steps = page.getByTestId("contribute-steps");
  await expect(steps).toBeVisible({ timeout: 20_000 });
  await expect(steps.locator("#wrap-amt")).toHaveValue("2000");
  await expect(steps.getByRole("link", { name: /test BNB/ })).toHaveAttribute("href", "https://www.bnbchain.org/en/testnet-faucet");
  await steps.getByRole("button", { name: "Step 2: send encrypted contribution" }).click();
  await expect(steps.getByText(/at least 167 .* minimum crowd of 3/)).toBeVisible();
  const first = Number(await steps.locator("#contrib-amt").inputValue());
  expect(first).toBeGreaterThanOrEqual(667);
  expect(first).toBeLessThan(2000);
  await steps.locator("#contrib-amt").fill("50");
  await expect(steps.getByText(/will not count toward the minimum crowd/)).toBeVisible();
  await expect(page.getByTestId("raise-details")).toContainText("Minimum crowd3 wallets");
});

test("a visitor who arrives on the shared link gets the normal title back on the home page", async ({ page }) => {
  const shared = await (await page.request.get("/open-raise.html")).text();
  expect(shared).toContain('<meta name="twitter:card" content="summary_large_image" />');
  await page.route(`**/raise/${open.launcher}`, (route) => route.fulfill({ contentType: "text/html", body: shared }));
  await page.goto(`/raise/${open.launcher}`);
  await expect(page).toHaveTitle("CipherRaise Open (CROPEN) | CipherRaise", { timeout: 20_000 });
  await page.getByRole("link", { name: /CipherRaise/ }).first().click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page).toHaveTitle("CipherRaise | Confidential token launches on BSC Testnet");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /^Explore encrypted contributions/);
});
