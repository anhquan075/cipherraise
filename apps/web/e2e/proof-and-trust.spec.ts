import { expect, test } from "@playwright/test";

test("the proof page separates shown, tested and not-shown claims, and every shown claim links a transaction", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/proof");
  await expect(page).toHaveTitle(/Proof \| CipherRaise/);
  await expect(page.getByRole("heading", { name: "Proof", level: 1 })).toBeVisible();

  const shown = page.getByTestId("proof-testnet");
  const tested = page.getByTestId("proof-tests");
  const open = page.getByTestId("proof-open");
  await expect(shown).toBeVisible();
  await expect(tested).toBeVisible();
  await expect(open).toBeVisible();

  // Every row in the "shown" section carries at least one explorer link to a full transaction hash.
  const shownRows = shown.locator("tbody tr");
  const rowCount = await shownRows.count();
  expect(rowCount).toBeGreaterThan(0);
  for (let i = 0; i < rowCount; i++) {
    const links = shownRows.nth(i).locator('a[href*="/tx/0x"], a[href*="repo.sourcify.dev/97/0x"]');
    expect(await links.count(), `row ${i} has no transaction or verification link`).toBeGreaterThan(0);
    const href = await links.first().getAttribute("href");
    expect(href).toMatch(/\/tx\/0x[0-9a-fA-F]{64}$|repo\.sourcify\.dev\/97\/0x[0-9a-fA-F]{40}$/);
  }

  // The "not shown yet" section never links a transaction, so it cannot be mistaken for proof.
  await expect(open.locator('a[href*="/tx/"]')).toHaveCount(0);
  await expect(open).toContainText("abortLaunch opens on 20 Dec");
  // What has since run is shown, with transactions, and is no longer listed as open.
  await expect(shown).toContainText("No contribution amount appears");
  await expect(open).not.toContainText("leak-check script is planned");
  await expect(open).toContainText("verified on BscScan");
  expect(errors).toEqual([]);
});

test("the proof page stays readable on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/proof");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("the visibility page lists who can do what, each row with its source file", async ({ page }) => {
  await page.goto("/visible");
  const trust = page.getByTestId("trust-assumptions");
  await expect(trust).toBeVisible();
  await expect(trust.getByRole("heading", { name: "Who can do what" })).toBeVisible();

  const rows = trust.locator("tbody tr");
  expect(await rows.count()).toBe(9);
  for (const who of [
    "Anyone watching the chain",
    "A contributor",
    "The raise creator",
    "The auditor, if one is named",
    "Zama's key holders",
    "Flap's Guardian",
    "Whoever serves the web app",
    "The keeper",
    "A relayer of a signed claim",
  ]) {
    await expect(trust.getByRole("cell", { name: who, exact: true })).toBeVisible();
  }
  // Every row names a source, and none claims anonymity.
  expect(await trust.locator("tbody code").count()).toBe(9);
  await expect(trust).not.toContainText(/anonymous|untraceable|unlinkable/i);
});
