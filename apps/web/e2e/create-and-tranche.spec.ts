import { expect, test } from "@playwright/test";

// The raise made in the Phase 3 run with a 10% creator tranche that vests over 30 days.
const TRANCHE_RAISE = "0xB0f59D04E32f921500407c7aFd3eA7f2c370ac63";

test("the Create page warns when the wallet limit is close to the maximum raise, and refuses a minimum under the floor", async ({ page }) => {
  await page.goto("/create");
  await expect(page.getByTestId("wallet-limit-warning")).toHaveCount(0);

  await page.locator("#create-walletCap").fill("2500");
  await expect(page.getByTestId("wallet-limit-warning")).toContainText("more than half");

  await page.locator("#create-walletCap").fill("3000");
  await expect(page.getByTestId("wallet-limit-warning")).toContainText("equals the maximum raise");

  await page.locator("#create-walletCap").fill("1500");
  await expect(page.getByTestId("wallet-limit-warning")).toHaveCount(0);

  await page.locator("#create-minRaise").fill("100");
  await page.locator("#create-minRaise").blur();
  await expect(page.locator("#create-minRaise-help")).toHaveClass(/err-txt/);
});

test("both launch targets preview valid creator splits only", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const fork of [false, true]) {
    await page.goto(fork ? "/create?target=fourmeme" : "/create");
    await page.getByRole("button", { name: /Advanced options/ }).click();
    const prefix = fork ? "#create-of-" : "#create-";
    const split = page.getByTestId("creator-share-disclosure");
    await expect(split).toContainText("Contributors · 100%");
    if (!fork) {
      const presets = page.getByRole("group", { name: "Quick creator share presets" });
      for (const percent of [5, 10, 20, 0]) {
        await presets.getByRole("button", { name: percent ? `${percent}%` : "None", exact: true }).click();
        await expect(split).toContainText(`Creator · ${percent}%`);
        await expect(split).toContainText(`Contributors · ${100 - percent}%`);
        await expect(split.locator(".pool-split__bar span")).toHaveCount(percent ? 2 : 1);
      }
    }
    await page.locator(`${prefix}creatorBps`).fill("750");
    await page.locator(`${prefix}vestingDuration`).fill("2592000");
    await expect(split).toContainText("Contributors · 92.5%");
    await expect(split).toContainText("Creator · 7.5%");
    await expect(split).toContainText("30 days");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await page.locator(`${prefix}creatorBps`).fill("2500");
    await expect(split).toHaveCount(0);
  }
});

test("a raise with a creator tranche states the share, the schedule and who gives it up", async ({ page }) => {
  await page.goto(`/raise/${TRANCHE_RAISE}`);
  const row = page.getByTestId("creator-share-row");
  await expect(row).toContainText("10%", { timeout: 20_000 });
  await expect(row).toContainText("30 days");
  await expect(row).toContainText("contributors share the rest");
  await expect(row).toContainText("public");
});
