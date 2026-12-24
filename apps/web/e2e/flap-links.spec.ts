import { expect, test } from "@playwright/test";
import dividends from "../src/data/flap-run-23.json" with { type: "json" };
import fork from "../src/data/openfour-run-22.json" with { type: "json" };
import { flapTokenUrl } from "../src/lib/flap-demo";
import { recordedRaises } from "../src/lib/recorded-raises";

test("the raise list links every token launched on Flap, and only those", async ({ page }) => {
  // Without the chain the list shows the recorded raises, so the rows are always the same.
  await page.route("https://bsc-testnet-rpc.publicnode.com/**", (route) => route.abort());
  await page.goto("/");
  const list = page.locator("section", { has: page.getByRole("heading", { name: "Raises on BSC Testnet" }) });
  await list.scrollIntoViewIfNeeded();
  await expect(list.getByRole("link", { name: / on Flap$/ })).toHaveCount(4);
  for (const raise of recordedRaises) {
    const row = list.locator(".hair-row", { hasText: `(${raise.symbol})` });
    const link = row.getByRole("link", { name: `${raise.symbol} on Flap` });
    await expect(link).toHaveCount(raise.flapToken ? 1 : 0);
    if (raise.flapToken) await expect(link).toHaveAttribute("href", flapTokenUrl(raise.flapToken));
  }
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test("a launched raise links its token to Flap beside the explorer, and a fork raise does not", async ({ page }) => {
  await page.goto(`/raise/${dividends.launcher}`);
  const token = page.getByTestId("token-row");
  await expect(token.getByRole("link", { name: "CRDIV on Flap" })).toHaveAttribute("href", flapTokenUrl(dividends.token), { timeout: 20_000 });
  await expect(token.getByRole("link")).toHaveCount(2);
  await page.goto(`/raise/${fork.launcher}`);
  await expect(token.getByRole("link")).toHaveCount(1, { timeout: 20_000 });
});

test("the raise list shows the three newest launches between the open raise and the recorded ones", async ({ page }) => {
  await page.goto("/");
  const list = page.locator("section", { has: page.getByRole("heading", { name: "Raises on BSC Testnet" }) });
  await list.scrollIntoViewIfNeeded();
  const rows = list.locator(".hair-row");
  await expect(rows).toHaveCount(recordedRaises.length + 4, { timeout: 20_000 });
  await expect(rows.nth(0)).toContainText("(CROPEN)");
  for (const row of [rows.nth(1), rows.nth(2), rows.nth(3)]) {
    await expect(row).toContainText(/Closed \d{1,2} \w{3}, \d{2}:\d{2} UTC/);
    await expect(row.getByRole("link", { name: / on Flap$/ })).toHaveAttribute("href", /^https:\/\/testnet\.flap\.sh\/bnb-testnet\/0x[0-9a-f]{36}7777$/);
  }
  await expect(rows.nth(4)).toContainText(recordedRaises[0]!.name);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});
