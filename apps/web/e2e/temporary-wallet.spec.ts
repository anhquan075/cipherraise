import { expect, test, type Page } from "@playwright/test";

const connected = (page: Page) => page.getByRole("button", { name: /^Disconnect wallet 0x/ });

for (const width of [320, 1440]) {
  test(`a visitor without a wallet extension gets one on the guest page at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/guest");
    const steps = page.locator(".guest-steps");
    // The warning is there before the wallet is.
    await expect(steps.getByText("Test money only")).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`offer-${width}.png`), animations: "disabled" });
    await steps.getByRole("button", { name: "Use a temporary wallet" }).click();
    await expect(connected(page)).toBeVisible();
    await expect(steps.getByText("This wallet has no test BNB.")).toBeVisible({ timeout: 20_000 });
    // It is on the right network at once, so only the raise itself is left.
    await expect(page.getByRole("button", { name: "Switch to BSC Testnet" })).toHaveCount(0);
    await expect(steps.getByRole("button", { name: "Start a guest raise" })).toBeEnabled({ timeout: 20_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("the temporary wallet survives a reload, and disconnecting keeps its address", async ({ page }) => {
  await page.goto("/guest");
  await page.getByRole("button", { name: "Use a temporary wallet" }).click();
  const name = await connected(page).getAttribute("aria-label");
  await page.reload();
  await expect(connected(page)).toHaveAttribute("aria-label", name!);
  await connected(page).click();
  await expect(page.getByRole("button", { name: "Connect testnet", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Connect testnet", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Use a temporary wallet" }).click();
  await expect(connected(page)).toHaveAttribute("aria-label", name!);
});

test("the wallet dialog offers it too, and never picks it by itself", async ({ page }, testInfo) => {
  await page.goto("/create");
  await page.getByRole("button", { name: "Connect testnet", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Connect wallet" });
  await expect(dialog.getByText("No wallet detected")).toBeVisible();
  await expect(connected(page)).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("dialog.png"), animations: "disabled" });
  await dialog.getByRole("button", { name: "Use a temporary wallet" }).click();
  await expect(dialog).toBeHidden();
  await expect(connected(page)).toBeVisible();
});

test("a browser that blocks storage says why there is no temporary wallet", async ({ page }) => {
  await page.addInitScript(() => {
    const { setItem } = Storage.prototype;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith("cipherraise.temporary-wallet")) throw new DOMException("denied", "QuotaExceededError");
      setItem.call(this, key, value);
    };
  });
  await page.goto("/guest");
  await page.getByRole("button", { name: "Use a temporary wallet" }).click();
  await expect(page.getByRole("alert")).toContainText("blocks storage");
  await expect(connected(page)).toHaveCount(0);
});
