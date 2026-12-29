import { expect, test } from "@playwright/test";
import priceLimit from "../src/data/price-limit.json" with { type: "json" };

// The raise made in the Phase 3 run with a 10% creator tranche that vests over 30 days.
const TRANCHE_RAISE = "0xB0f59D04E32f921500407c7aFd3eA7f2c370ac63";

test("the Create page explains what switching off the minimum crowd costs, and refuses a minimum under the floor", async ({ page }) => {
  await page.goto("/create");
  const crowd = page.locator("#create-minContributors");
  await expect(crowd).toHaveValue("3");
  await expect(page.locator("#create-minContributors-help")).toHaveCount(0);
  await crowd.fill("0");
  await expect(page.locator("#create-minContributors-help")).toContainText("gives their amounts away");
  await crowd.fill("1");
  await crowd.blur();
  await expect(page.locator("#create-minContributors-help")).toContainText("at least 2");
  await crowd.fill("3");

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

test("Create uses v3.3.0 until hidden price limits are switched on, then their own factory", async ({ page }) => {
  await page.goto("/create");
  const target = page.getByTestId("launch-target-switch");
  await expect(target).toContainText("v3.3.0");
  await expect(page.getByTestId("price-ladder")).toHaveCount(0);
  await page.getByTestId("pricing-choice").getByRole("button", { name: "Hidden limits", exact: true }).click();
  await expect(target).toContainText("price-v0.1.0");
  await expect(target.locator(`a[href*="${priceLimit.launcherFactory}" i]`)).toBeVisible();
  await expect(page.getByTestId("price-ladder")).toBeVisible();
});
