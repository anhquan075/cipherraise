import { expect, test } from "@playwright/test";
import open from "../src/data/open-raise.json" with { type: "json" };

test("disabled submit explains the missing address on Tab without submitting", async ({ page }) => {
  await page.goto("/auditor");
  const input = page.getByRole("textbox", { name: "Launcher address" });
  const button = page.getByRole("button", { name: "Open auditor view" });
  await expect(button).toBeDisabled();
  await expect(button).toHaveAccessibleDescription(/40 hex digits/);
  await input.press("Tab");
  const tip = page.getByRole("tooltip");
  await expect(tip).toContainText("40 hex digits");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/auditor$/);
  await page.keyboard.press("Escape");
  await expect(tip).toBeHidden();
  await input.fill(`0x${"1".repeat(40)}`);
  await expect(button).toBeEnabled();
  await expect(button).not.toHaveAttribute("aria-describedby");
});

test("hover explains the first call and leaves Sandbox playback alone", async ({ page }) => {
  await page.goto("/sandbox");
  const previous = page.getByRole("button", { name: "Previous call" });
  await expect(previous).toBeDisabled();
  const anchor = page.locator(".hint-anchor").filter({ has: previous });
  await anchor.hover();
  await expect(page.getByRole("tooltip")).toContainText("first call");
  await page.mouse.move(0, 0);
  await expect(page.getByRole("tooltip")).toBeHidden();
  await expect(page.getByRole("progressbar", { name: "Walkthrough progress" })).toHaveAttribute("aria-valuenow", "1");
});

test("Claim share explains how to unlock on every hover", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/raise/0xB0f59D04E32f921500407c7aFd3eA7f2c370ac63");
  const button = page.locator("#claim-share").getByRole("button", { name: "Claim share", exact: true });
  await expect(button).toBeDisabled({ timeout: 15_000 });
  await expect(button).toHaveAccessibleDescription(/Connect testnet.*wallet you used to contribute/);
  await button.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const tip = page.getByRole("tooltip");
  for (const position of [0.5, 0.15, 0.85]) {
    const box = (await button.boundingBox())!;
    await page.mouse.move(box.x + position * box.width, box.y + box.height / 2);
    await expect(tip).toContainText("wallet you used to contribute");
    await expect(tip).toBeInViewport({ ratio: 1 });
    if (position === 0.5) await page.screenshot({ path: testInfo.outputPath("claim-hint.png"), animations: "disabled" });
    await page.mouse.move(0, 0);
    await expect(tip).toBeHidden();
  }
});

test.describe("touch hints", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 740 } });
  test("a tap explains a disabled wallet action and a dialog submit without activating either", async ({ page }, testInfo) => {
    await page.goto("/wallet");
    const wrap = page.getByRole("button", { name: "Wrap to confidential" });
    await expect(wrap).toBeDisabled();
    await page.locator(".hint-anchor").filter({ has: wrap }).tap();
    const tip = page.getByRole("tooltip");
    await expect(tip).toContainText("Connect your wallet");
    await expect(tip).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath("wallet-hint.png") });
    await page.getByRole("button", { name: "Find a raise" }).tap();
    const dialog = page.getByRole("dialog", { name: "Find a raise" });
    await dialog.locator(".hint-anchor").tap();
    await expect(dialog.getByRole("tooltip")).toContainText("BscScan");
    await expect(tip).toBeInViewport({ ratio: 1 });
    await dialog.getByRole("textbox").tap();
    await expect(tip).toBeHidden();
    await expect(page).toHaveURL(/\/wallet$/);
  });

  test("a hint stays while content loads above it and closes when the page really scrolls", async ({ page }) => {
    await page.goto("/wallet");
    const wrap = page.getByRole("button", { name: "Wrap to confidential" });
    const anchor = page.locator(".hint-anchor").filter({ has: wrap });
    const tip = page.getByRole("tooltip");
    await expect(page.locator(".asset-contracts").first()).toBeAttached();
    await expect(async () => {
      await anchor.tap();
      await expect(tip).toBeVisible({ timeout: 500 });
    }).toPass();
    const before = await page.evaluate(() => window.scrollY);
    // The browser scrolls to hold the button in place when something above the screen grows.
    await page.evaluate(() => {
      const late = document.createElement("div");
      late.style.height = "80px";
      document.querySelector("main")!.prepend(late);
    });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before);
    await page.waitForTimeout(200);
    await expect(tip).toBeVisible();
    await page.evaluate(() => window.scrollBy({ top: 60, behavior: "instant" }));
    await expect(tip).toBeHidden();
  });
});

test("an info hint explains a term by mouse, keyboard and screen reader, and stays out of the way", async ({ page }) => {
  await page.goto(`/raise/${open.launcher}`);
  const steps = page.getByTestId("contribute-steps");
  const info = steps.getByRole("button", { name: "About the amount to wrap" });
  await expect(info).toHaveAccessibleDescription(/Every wallet gets the same suggestion/, { timeout: 20_000 });
  const tip = page.getByRole("tooltip");
  await expect(tip).toHaveCount(0);
  await info.hover();
  await expect(tip).toContainText("unwrapping it shows the difference");
  await expect(tip).toBeInViewport({ ratio: 1 });
  await page.mouse.move(0, 0);
  await expect(tip).toHaveCount(0);
  await info.focus();
  await expect(tip).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
  await expect(page).toHaveURL(`/raise/${open.launcher}`);
});

// Explanations belong in a hint or behind a click. This is what a visitor sees before touching anything.
for (const [path, limit] of [["/", 365], ["/sandbox", 315], ["/proof", 245], [`/raise/${open.launcher}`, 255],
  ["/raise/0xB01b12EcF0eaFdeBF3821872094fac3a9DBE1169", 230], ["/create", 150], ["/create?target=fourmeme", 138], ["/wallet", 140], ["/visible", 255], ["/auditor", 115], ["/guest", 100],
  ["/raises", 260], ["/judges", 200], ["/openfour-preview", 125], ["/nope", 35]] as const) {
  test(`${path} keeps its visible text short`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("main h1, main h2").first()).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(2_500);
    const { words, long } = await page.locator("main").evaluate((main: HTMLElement) => {
      // A rolling counter holds every digit it can show.
      main.querySelectorAll(".odo__cells").forEach((counter) => counter.remove());
      return {
        words: main.innerText.trim().split(/\s+/).length,
        long: [...main.querySelectorAll<HTMLElement>("p, li, dd, td")].filter((el) => !el.querySelector("p, li, dd, div"))
          .map((el) => el.innerText.trim()).filter((text) => text.split(/\s+/).length > 18),
      };
    });
    expect(long).toEqual([]);
    expect(words).toBeLessThanOrEqual(limit);
  });
}
