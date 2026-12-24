import { expect, test } from "@playwright/test";
import open from "../src/data/open-raise.json" with { type: "json" };
import guest from "../src/data/guest-raise.json" with { type: "json" };

/** A guest raise a scripted wallet of ours took from start to claim on 24 Dec 2026. */
const LAUNCHED = "0x9DcE5AC82ffF6292c385564945944b82882B97d2";

for (const width of [320, 390, 1440]) {
  test(`the home page leads one visitor to a guest raise at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    const start = page.locator(".hero-actions").getByRole("link", { name: "Start a guest raise" });
    await expect(start).toBeInViewport({ ratio: 1 });
    await start.click();
    await expect(page).toHaveURL("/guest");
    await expect(page.getByRole("heading", { name: "Guest raise", exact: true })).toBeVisible();
    // Said before anything can be started, not after.
    await expect(page.getByText("Two of the three wallets are ours")).toBeVisible();
    await expect(page.locator(".guest-steps > li")).toHaveCount(4);
    await expect(page.locator(".guest-steps").getByRole("button", { name: "Connect testnet wallet" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: testInfo.outputPath(`guest-${width}.png`), animations: "disabled", fullPage: true });
  });
}

test("a guest raise cannot start without a wallet, and the button says why", async ({ page }) => {
  await page.goto("/guest");
  const start = page.locator(".guest-steps").getByRole("button", { name: "Start a guest raise" });
  await expect(start).toBeDisabled();
  await expect(start).toHaveAccessibleDescription(/Connect your wallet/);
});

for (const width of [320, 1440]) {
  test(`a guest raise names both of our wallets at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/raise/${LAUNCHED}`);
    const guide = page.getByTestId("guest-guide");
    await expect(guide).toContainText("Guest raise: two of the three wallets are ours", { timeout: 20_000 });
    for (const filler of guest.fillers) await expect(guide.locator(`a[href$="${filler}"]`)).toBeVisible();
    await expect(guide).toHaveAttribute("data-step", "over");
    await expect(guide.getByRole("link", { name: "Start a guest raise" })).toHaveAttribute("href", "/guest");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: testInfo.outputPath(`raise-${width}.png`), animations: "disabled" });
  });
}

test("other raises carry no guest label", async ({ page }) => {
  await page.goto(`/raise/${open.launcher}`);
  await expect(page.getByTestId("raise-status")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("guest-guide")).toHaveCount(0);
});
