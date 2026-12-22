import { expect, test } from "@playwright/test";
import current from "../src/data/current-runs.json" with { type: "json" };

test("the raise outcome changes the path and destination together", async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const path = page.locator("#how-it-works");
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    for (const [name, outcome, link] of [
      ["Above the cap", "Get the rest", `/raise/${current.run16.launcher}`],
      ["Wallet limit", "Full return", "/sandbox?tour=1"],
      ["Minimum missed", "Claim refund", `/raise/${current.run17.launcher}`],
      ["Goal met", "Claim shares", "/proof?run=23&step=shares"],
    ]) {
      const button = path.getByRole("button", { name });
      await button.press("Enter");
      await expect(button).toHaveAttribute("aria-pressed", "true");
      await expect(path.getByRole("list")).toContainText(outcome);
      expect((await path.getByRole("link").getAttribute("href"))?.startsWith(link)).toBe(true);
      expect(await path.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await path.screenshot({ path: testInfo.outputPath(`outcome-${width}.png`), animations: "disabled" });
  }
});

test.describe("landing page: observer and wallet view", () => {
  test("amounts stay redacted until the example wallet decrypts, and the address is public throughout", async ({ page }) => {
    await page.goto("/");
    const lens = page.getByTestId("home-lens");
    await lens.scrollIntoViewIfNeeded();

    await expect(lens).toContainText("Address is public");
    await expect(lens).toContainText("Example data");
    await expect(lens).not.toContainText("1,250");

    await lens.getByRole("button", { name: "Decrypt as this wallet" }).click();
    await expect(lens).toContainText("1,250");
    await expect(lens).toContainText("3,750");
    await expect(lens).not.toContainText(/anonymous/i);

    await lens.getByRole("button", { name: "Seal again" }).click();
    await expect(lens).not.toContainText("1,250");
  });
});
