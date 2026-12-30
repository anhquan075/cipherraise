import { expect, test } from "@playwright/test";

for (const width of [320, 1440]) {
  test(`the team page says what each button needs before it can be pressed at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/team");
    await expect(page.getByRole("heading", { name: "Team runs" })).toBeVisible();
    const run = page.getByTestId("team-run");
    const start = run.getByRole("button", { name: /^Pay .* and run$/ });
    await expect(start).toBeDisabled();
    await expect(start).toHaveAccessibleDescription("Connect a wallet first.");
    await expect(start).toHaveText("Pay 0.016 test BNB and run");
    await run.getByRole("radio", { name: /Three wallets/ }).check();
    await expect(start).toHaveText("Pay 0.012 test BNB and run");
    await page.getByRole("button", { name: "Connect testnet", exact: true }).click();
    await page.getByRole("dialog", { name: "Connect wallet" }).getByRole("button", { name: "Use a temporary wallet" }).click();
    // A new wallet is empty, so no run can start with it.
    await expect(start).toHaveAccessibleDescription(/needs 0\.012 test BNB\. It has 0 test BNB/, { timeout: 20_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: testInfo.outputPath(`team-${width}.png`), animations: "disabled", fullPage: true });
  });
}
