import { expect, test } from "@playwright/test";
import current from "../src/data/current-runs.json" with { type: "json" };
import run23 from "../src/data/flap-run-23.json" with { type: "json" };

const paths = ["/", "/sandbox", "/proof", `/raise/${current.run19.launcher}`, "/create", "/wallet", "/visible", "/auditor", "/member"];
const main = ["/guest", "/raises", "/create", "/sandbox", "/proof"];
const more = ["/wallet", "/auditor", "/member", "/visible", "/judges", "/flap", "/openfour-preview"];

test("Wallet expands verified custom contracts and clears them on token change", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 820 });
  await page.goto("/wallet");
  const details = page.getByTestId("wallet-ctoken-details");
  const summary = details.locator("summary");
  await expect(summary).toBeVisible({ timeout: 15_000 });
  await expect(details.locator("dl")).toBeHidden();
  await summary.press("Enter");
  await expect(details.locator("dl")).toContainText("CipherRaise deployment");
  await page.getByRole("button", { name: /Custom.*cTOKEN/ }).click();
  const input = page.locator("#wallet-custom-token");
  await input.fill(run23.shareToken);
  await expect(details.locator("dl")).toBeVisible({ timeout: 15_000 });
  await expect(details.getByRole("link")).toHaveText([run23.shareToken, run23.token, run23.launcher], { ignoreCase: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await details.screenshot({ path: testInfo.outputPath("contracts-320.png"), animations: "disabled" });
  await input.clear();
  await expect(details).toHaveCount(0);
});

test("the first action fits on each demo page without sideways scrolling", async ({ page }, testInfo) => {
  test.setTimeout(75_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const actions = [".hero-actions a", ".flow-tab", ".payout-score", 'a[href*="testnet.flap.sh"]',
    ".launch-target button", '[data-testid="wallet-workbench"] .quick-chip', '[aria-label="Example pool size"] button', ".auditor-lookup input", ".member-page .btn--primary"];
  for (const [index, path] of paths.entries()) {
    await page.goto(path);
    const first = page.locator(actions[index]).first();
    await expect(first).toBeVisible({ timeout: 15_000 });
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(first, `${path} at ${width}`).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(width);
      if (path.startsWith("/raise/")) {
        const total = page.locator(".raise-total__num");
        await expect(total).toContainText(`${Math.floor(Number(current.run19.revealedTotal) / 1e6).toLocaleString("en-US")}.`);
        expect(await total.evaluate(el => {
          const range = document.createRange();
          range.selectNodeContents(el.firstChild!);
          const lines = [...range.getClientRects()];
          const fraction = [...el.querySelector(".raise-total__fraction")!.getClientRects()];
          return lines.length === 1 && fraction.length === 1 && fraction[0]!.top < lines[0]!.bottom ? 1 : 2;
        }), `Raise total lines at ${width}`).toBe(1);
      }
      if (width === 390 || width === 1440) {
        await page.screenshot({ path: testInfo.outputPath(`page-${index}-${width}.png`), animations: "disabled" });
      }
    }
  }
});

test("without JavaScript the browser shows the explanation instead of a loader", async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.goto("/");
  await expect(page.getByText(/CipherRaise runs in the browser/)).toBeVisible();
  await expect(page.locator(".page-loader")).toBeHidden();
  await page.close();
});

test("the startup loader works before JavaScript and respects reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const entry = /\/(?:assets\/index-[^/]+\.js|src\/main\.tsx)$/;
  await page.route(entry, (route) => route.abort());
  await page.goto("/wallet");
  const loader = page.getByRole("status").filter({ hasText: "Loading CipherRaise" });
  await expect(loader).toBeInViewport();
  await expect(loader).toHaveCSS("animation-name", "loader-in");
  await loader.evaluate(async (el) => {
    const image = new Image();
    image.src = getComputedStyle(el, "::before").backgroundImage.slice(5, -2);
    await image.decode();
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(loader).toHaveCSS("animation-name", "none");
  await expect.poll(() => loader.evaluate((el) =>
    getComputedStyle(el, "::before").backgroundImage.includes("favicon.svg")
  )).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("a deep link starts in parallel with the app and can recover from a failed startup", async ({ page }) => {
  const proof = page.waitForRequest(/\/(?:assets\/Proof-[^/]+\.js|src\/pages\/Proof\.tsx)$/);
  const bootstrap = /\/(?:assets\/bootstrap-[^/]+\.js|src\/bootstrap\.tsx)$/;
  // Hold startup until Proof starts downloading. Removing interception mid-load can lose sibling requests.
  await page.route(bootstrap, async route => {
    await proof;
    await route.abort();
  });
  await page.goto("/proof?view=presets", { waitUntil: "commit" });
  await proof;
  await expect(page.getByRole("link", { name: "Reload page" })).toBeVisible();
  await page.unroute(bootstrap);
  await page.getByRole("link", { name: "Reload page" }).click();
  await expect(page.getByRole("region", { name: "Preset checks" })).toBeVisible();
});

test("reduced motion navigation ignores a late page and restores it on forward", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/create");
  const heading = page.locator("main h1");
  await expect(heading).toHaveText("Create a raise");
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const walletModule = /\/(?:assets\/Wallet-[^/]+\.js|src\/pages\/Wallet\.tsx)$/;
  await page.route(walletModule, async (route) => {
    await gate;
    await route.continue();
  });
  const nav = page.getByRole("navigation", { name: "Primary navigation" });
  await nav.getByRole("button", { name: "More pages" }).click();
  await nav.getByRole("link", { name: "Token wallet" }).click();
  await expect(page.getByText("Loading page")).toBeVisible();
  await page.goBack();
  await expect(heading).toHaveText("Create a raise");
  const downloaded = page.waitForResponse(walletModule);
  release();
  await (await downloaded).finished();
  await expect(heading).toHaveText("Create a raise");
  await page.goForward();
  await expect(heading).toHaveText("Token wallet");
});

test("only pending routes show a loader, and a failed import offers a reload", async ({ page }) => {
  await page.goto("/create");
  await expect(page.locator("main h1")).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Primary navigation" });
  const loader = page.getByRole("status").filter({ hasText: "Loading page" });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/(?:assets\/Wallet-[^/]+\.js|src\/pages\/Wallet\.tsx)$/, async (route) => {
    await gate;
    await route.continue();
  });
  await nav.getByRole("button", { name: "More pages" }).click();
  await nav.getByRole("link", { name: "Token wallet" }).click();
  await expect(loader).toBeInViewport();
  await expect(nav).toBeVisible();
  release();
  await expect(loader).toHaveCount(0);
  await expect(page.locator("main h1")).toBeVisible();
  await nav.getByRole("link", { name: "Create" }).click();
  await expect(page).toHaveURL(/\/create$/);
  await expect(loader).toHaveCount(0);
  await page.route(/\/(?:assets\/Visible-[^/]+\.js|src\/pages\/Visible\.tsx)$/, (route) => route.abort());
  await nav.getByRole("button", { name: "More pages" }).click();
  await nav.locator('[href="/visible"]').click();
  await expect(page.getByRole("link", { name: "Reload page" })).toBeVisible();
  await expect(loader).toHaveCount(0);
});

for (const width of [320, 390, 768, 1153, 1281, 1361, 1440]) {
  test(`the logo replaces Home in the header but not the footer at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/create");
    const primary = page.getByRole("navigation", { name: "Primary navigation" });
    const logo = page.getByRole("banner").getByRole("link", { name: "CipherRaise home" });
    await expect(logo).toHaveAttribute("href", "/");
    const footer = page.getByRole("navigation", { name: "Explore" });
    const toggle = page.getByRole("button", { name: "Open menu" });
    if (width <= 672) {
      await toggle.press("Enter");
      await expect(primary.getByRole("link", { name: "Try a raise" })).toBeFocused();
    }
    const moreButton = primary.getByRole("button", { name: "More pages" });
    // A phone menu is already open, so it lists every page at once.
    await expect(moreButton).toBeVisible({ visible: width > 672 });
    if (width > 672) await moreButton.click();
    await page.evaluate(() => document.fonts.ready);
    const footerMore = page.getByRole("contentinfo").getByRole("navigation", { name: "More pages" });
    for (const [menu, expected] of [[primary, [...main, ...more]], [footer, ["/", ...main]], [footerMore, more]] as const) {
      const links = menu.getByRole("link");
      await expect(links).toHaveCount(expected.length);
      expect(await links.evaluateAll((items) => items.map((link) => link.getAttribute("href")))).toEqual(expected);
      expect(await links.evaluateAll((items) => items.every((link) => {
        const { left, right, height } = link.getBoundingClientRect();
        return left >= 0 && right <= window.innerWidth && height > 0;
      }))).toBe(true);
    }
    await expect(primary.locator('[aria-current="page"]')).toHaveText("Create");
    if (width > 1152) {
      const last = await moreButton.boundingBox();
      const search = await page.getByRole("button", { name: "Find a raise" }).boundingBox();
      expect(last!.x + last!.width).toBeLessThan(search!.x);
    }
    await primary.getByRole("link", { name: "Auditor view" }).click();
    await expect(page).toHaveURL(/\/auditor$/);
    if (width <= 672) await expect(primary).toBeHidden();
    else await expect(primary.getByRole("link", { name: "Auditor view" })).toBeHidden();
    await footer.getByRole("link", { name: "Proof" }).click();
    await expect(page).toHaveURL(/\/proof$/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await logo.click();
    await expect(logo).toHaveAttribute("aria-current", "page");
  });
}

test("Find a raise stays centered with reachable actions on Proof", async ({ page }, testInfo) => {
  await page.goto("/proof");
  const trigger = page.getByRole("button", { name: "Find a raise" });
  const dialog = page.getByRole("dialog", { name: "Find a raise" });
  for (const [width, height] of [[1586, 1000], [1024, 768], [390, 844], [320, 568], [844, 390]]) {
    await page.setViewportSize({ width, height });
    await trigger.click();
    await expect(dialog).toBeInViewport({ ratio: 1 });
    const box = (await dialog.boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThan(2);
    const close = dialog.getByRole("button", { name: "Close search" });
    await expect(close).toBeInViewport({ ratio: 1 });
    await dialog.getByRole("textbox").fill("CRDIV");
    await expect(dialog.getByRole("button", { name: "Open", exact: true })).toBeInViewport({ ratio: 1 });
    expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
    if (width === 390 || width === 1586) {
      await page.screenshot({ path: testInfo.outputPath(`search-${width}.png`), animations: "disabled" });
    }
    await close.click();
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  }
});

test("search validates an address and supports keyboard selection of a verified refund", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/wallet");
  await expect(page.getByRole("button", { name: "Find a raise" })).toBeVisible();
  const dialog = page.getByRole("dialog", { name: "Find a raise" });
  const input = dialog.getByRole("textbox");
  // The button can be on screen a moment before the page listens for keys.
  await expect(async () => {
    if (!await dialog.isVisible()) await page.keyboard.press("/");
    await expect(input).toBeFocused({ timeout: 500 });
  }).toPass({ timeout: 10_000 });
  await input.fill("0x12");
  await input.press("Enter");
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await input.press("ArrowUp");
  await expect(dialog.getByRole("link", { name: new RegExp(current.run17.name) })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/raise/${current.run17.launcher}`);
  await expect(dialog).toBeHidden();
  await page.keyboard.press("Control+k");
  await expect(input).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
