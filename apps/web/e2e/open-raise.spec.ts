import { expect, test } from "@playwright/test";
import open from "../src/data/open-raise.json" with { type: "json" };
import large from "../src/data/flap-run-14.json" with { type: "json" };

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
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const overlaps = await list.locator(".hair-row").evaluateAll((rows) => rows.filter((row) => {
      const name = row.querySelector("strong")!.getBoundingClientRect();
      return [...row.lastElementChild!.children].some((figure) => {
        const box = figure.getBoundingClientRect();
        return box.left < name.right && box.right > name.left && box.top < name.bottom && box.bottom > name.top;
      });
    }).length);
    expect(overlaps, `names covered by figures at ${width}px`).toBe(0);
  }
});

test("a visitor starts on an amount that counts toward the minimum crowd", async ({ page }) => {
  test.skip(Date.now() >= open.closesAt * 1000, "the recorded raise has closed");
  await page.goto(`/raise/${open.launcher}`);
  const steps = page.getByTestId("contribute-steps");
  await expect(steps).toBeVisible({ timeout: 20_000 });
  await expect(steps.locator("#wrap-amt")).toHaveValue("2000");
  const faucet = steps.getByRole("region", { name: "Get test BNB first" });
  await expect(faucet.getByRole("button", { name: "Connect testnet wallet" })).toBeVisible();
  await steps.getByRole("button", { name: "Step 2: send your encrypted amount" }).click();
  await expect(steps.getByText(/at least 167 .* minimum crowd of 3/)).toBeVisible();
  const first = Number(await steps.locator("#contrib-amt").inputValue());
  expect(first).toBeGreaterThanOrEqual(667);
  expect(first).toBeLessThan(2000);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const place of ["center", "start"] as const) {
    await steps.locator("#contrib-amt").evaluate((field, block) => field.scrollIntoView({ block }), place);
    expect(await steps.evaluate((root) => {
      const heading = root.querySelectorAll(".step__trigger")[1]!.getBoundingClientRect();
      return [...root.querySelectorAll("#contrib-amt, #crowd-minimum")].every((item) => item.getBoundingClientRect().top >= heading.bottom);
    }), "the step heading leaves the amount and its hint readable").toBe(true);
  }
  await steps.locator("#contrib-amt").fill("50");
  await expect(steps.getByText(/will not count toward the minimum crowd/)).toBeVisible();
  await expect(page.getByTestId("raise-details")).toContainText("Minimum crowd3 wallets");
});

test("a large raise lists a few receipts in even columns and shows the rest on request", async ({ page }) => {
  await page.goto(`/raise/${large.launcher}`);
  await page.getByRole("button", { name: /^Fund/ }).click({ timeout: 20_000 });
  const evidence = page.getByRole("region", { name: "Fund evidence" });
  await expect(evidence.getByRole("listitem")).toHaveCount(9);
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const widths = await evidence.getByRole("listitem").evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().width)));
    expect(Math.max(...widths) - Math.min(...widths), `receipt widths at ${width}px`).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  for (const width of [320, 390, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.locator(".raise-total__unit").evaluate((unit) => {
      const range = document.createRange();
      range.selectNodeContents(unit);
      return range.getClientRects().length;
    }), `the currency stays on one line at ${width}px`).toBe(1);
  }
  await evidence.getByRole("button", { name: "Show all 51 transactions" }).click();
  await expect(evidence.getByRole("listitem")).toHaveCount(51);
  await evidence.getByRole("button", { name: "Show fewer" }).click();
  await expect(evidence.getByRole("listitem")).toHaveCount(9);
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

test("the proof page invites readers to test a contribution themselves, until the sale is over", async ({ page }) => {
  await page.clock.setFixedTime(beforeClose);
  await page.goto("/proof");
  const invite = page.getByRole("region", { name: "Test it yourself" });
  await expect(invite).toContainText("Connect a testnet wallet");
  await expect(invite.getByRole("link", { name: "Join the open raise" })).toHaveAttribute("href", `/raise/${open.launcher}`);
  await expect(invite.getByRole("link", { name: "See a raise with 50 test wallets" })).toHaveAttribute("href", `/raise/${large.launcher}`);
  await page.clock.setFixedTime((open.closesAt + 60) * 1000);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Proof", exact: true })).toBeVisible();
  await expect(invite).toHaveCount(0);
});
