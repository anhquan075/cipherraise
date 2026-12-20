import { expect, test } from "@playwright/test";

test("recorded launch figures fit their columns without scrolling", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const figures = page.locator(".home-figure dd");
  await expect(figures.first()).toContainText("2,000 cUSD");
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 390, 768, 833, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(() => figures.evaluateAll((items) =>
      items.filter((item) => item.getBoundingClientRect().right > item.parentElement!.getBoundingClientRect().right + 1 ||
        item.scrollWidth > item.clientWidth + 1).map((item) => item.textContent)
    )).toEqual([]);
  }
});

test.describe("landing page: scroll-tilt comparator", () => {
  test("the panel lies back below the fold and is flat once scrolled to", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    const card = page.locator(".scroll-stage__card");
    await expect(card).toHaveCount(1);

    // Below the fold the panel is tilted: its transform carries a 3D rotation.
    const tilted = await card.evaluate((el) => getComputedStyle(el).transform);
    expect(tilted).not.toBe("none");

    await page.getByTestId("leak-comparator").scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 400);
    await expect
      .poll(async () => card.evaluate((el) => getComputedStyle(el).transform), { timeout: 5_000 })
      .toMatch(/^matrix\(1, 0, 0, 1, 0, 0\)$|^none$/);
  });

  test("reduced motion leaves the panel flat", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const transform = await page.locator(".scroll-stage__card").evaluate((el) => getComputedStyle(el).transform);
    expect(transform).toBe("none");
    await expect(page.locator(".hero-motion canvas")).toHaveCount(0);
    await expect(page.locator(".hero-motion-toggle")).toHaveCount(0);
  });

  test("the desktop backdrop can be paused and is released on narrow screens", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await expect(page.locator(".hero-motion canvas")).toHaveCount(1);
    await page.getByRole("button", { name: "Pause motion" }).click();
    await expect(page.getByRole("button", { name: "Play motion" })).toHaveAttribute("aria-pressed", "true");
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator(".hero-motion canvas")).toHaveCount(0);
    await page.getByRole("button", { name: "Play motion" }).click();
    await expect(page.getByRole("button", { name: "Pause motion" })).toHaveAttribute("aria-pressed", "false");
  });

  test("tabs switch the stage, the arrow keys move between them, and the call is highlighted", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    const comparator = page.getByTestId("leak-comparator");
    await comparator.scrollIntoViewIfNeeded();

    const tabs = comparator.getByRole("tab");
    await expect(tabs).toHaveCount(5);
    await expect(tabs.first()).toHaveAttribute("aria-selected", "true");

    // The CipherRaise call names its contract and function in their own tones.
    const good = comparator.locator('[data-design="cipherRaise"]');
    await expect(good).toContainText("Amount encrypted");
    await expect(good.locator(".cmp__code")).toBeHidden();
    await comparator.getByRole("button", { name: "Example contract calls" }).click();
    await expect(good.locator(".cmp__code")).toBeVisible();
    await expect(good.locator(".syn--contract")).toHaveText("cUSD");
    await expect(good.locator(".syn--fn")).toHaveText("confidentialTransferAndCall");
    const fnColour = await good.locator(".syn--fn").evaluate((el) => getComputedStyle(el).color);
    const proseColour = await good.locator(".cmp__code").evaluate((el) => getComputedStyle(el).color);
    expect(fnColour).not.toBe(proseColour);

    await tabs.first().focus();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(tabs.nth(1)).toBeFocused();
    await expect(good.locator(".syn--fn").first()).toHaveText("select");

    await page.keyboard.press("End");
    await expect(tabs.nth(4)).toHaveAttribute("aria-selected", "true");
    // A stage with no integration shows a sentence, not code.
    await expect(comparator.locator(".cmp__code--none")).toHaveCount(1);

    await page.keyboard.press("ArrowRight");
    await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
  });

  test("the comparator fits at 390px with no sideways scroll", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.getByTestId("leak-comparator").scrollIntoViewIfNeeded();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
