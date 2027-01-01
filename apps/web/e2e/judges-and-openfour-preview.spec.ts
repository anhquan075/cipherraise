import { expect, test } from "@playwright/test";

for (const vp of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
]) {
  test(`/judges and /openfour-preview render cleanly on ${vp.name}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.getByRole("link", { name: "Run our live checks" }).click();
    await expect(page).toHaveURL(/\/judges$/);
    await expect(page.getByTestId("judges-page")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Judge checks", level: 1 })).toBeVisible();
    // All five questions are on the page before the chain answers, and every one gets an answer.
    await expect(page.locator(".check")).toHaveCount(5);
    await expect(page.locator('.check[data-status="pending"]')).toHaveCount(0, { timeout: 30_000 });
    await expect(page.locator('.check[data-status="fail"]')).toHaveCount(0);

    const dlPromise = page.waitForEvent("download");
    await page.getByTestId("download-judge-receipt").click();
    const dl = await dlPromise;
    expect(dl.suggestedFilename()).toBe("cipherraise-judge-verification.json");

    await page.getByRole("contentinfo").getByRole("link", { name: "OpenFour modules" }).click();
    await expect(page).toHaveURL(/\/openfour-preview$/);
    await expect(page.getByTestId("openfour-preview-page")).toBeVisible();
    await expect(page.getByText("CipherRaiseTradeModule")).toBeVisible();
    await expect(page.getByText("CipherRaiseCustomData")).toBeVisible();

    await page.getByTestId("run-sniper-probe").click();
    await expect(page.getByText(/^(Refused\. Only the raise|No answer from BSC)/)).toBeVisible({ timeout: 20_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(vp.width);

    expect(errors.filter((e) => !e.includes("Failed to fetch") && !e.includes("net::ERR"))).toEqual([]);
  });
}
