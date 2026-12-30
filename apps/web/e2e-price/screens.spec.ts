import { expect, test, type Page } from "@playwright/test";
import { LAUNCHER, answer, open, refuses, type Chain } from "./chain";

const WIDTHS = [320, 390, 768, 1440];

/** Answers every read of the chain from `chain`. Nothing reaches a network, and no wallet request is sent. */
async function visit(page: Page, path: string, chain: Partial<Chain> = {}) {
  const state = { ...open, ...chain };
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.method() !== "POST") {
      return new URL(request.url()).hostname === "127.0.0.1" ? route.continue() : route.abort();
    }
    let body: unknown;
    try { body = request.postDataJSON(); } catch { return route.abort(); }
    const calls = [body].flat() as { id: number; method: string; params: never }[];
    const replies = calls.map((call) => ({
      jsonrpc: "2.0", id: call.id,
      ...(refuses(call) ? { error: { code: 3, message: "execution reverted" } } : { result: answer(state, call) ?? null }),
    }));
    return route.fulfill({ json: Array.isArray(body) ? replies : replies[0] });
  });
  await page.goto(path);
}

const raise = `/raise/${LAUNCHER}`;

async function connect(page: Page) {
  await page.getByRole("button", { name: "Connect testnet", exact: true }).click();
  await page.getByRole("dialog", { name: "Connect wallet" }).getByRole("button", { name: "Use a temporary wallet" }).click();
  await expect(page.getByRole("button", { name: /^Disconnect wallet 0x/ })).toBeVisible();
}

async function fits(page: Page) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `no sideways scroll at ${width}px`).toBeLessThanOrEqual(width);
  }
}

/** Kept as pictures of the run, at the size of a desktop and a phone. */
async function picture(page: Page, name: string, path: (file: string) => string) {
  for (const [size, width] of [["desktop", 1440], ["phone", 390]] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path(`${name}-${size}.png`), fullPage: true, animations: "disabled" });
  }
}

test("an open raise shows its eight prices and one button that waits for the highest one", async ({ page }, info) => {
  await visit(page, raise);
  await expect(page.getByTestId("raise-status")).toContainText("Price per million tokens", { timeout: 20_000 });
  await expect(page.getByTestId("raise-status")).toContainText("Sealed");
  await connect(page);
  const steps = page.getByTestId("contribute-steps");
  await expect(steps).toContainText("Contribute with one button");
  const prices = steps.getByRole("radio");
  await expect(prices).toHaveCount(8);
  await expect(steps.getByRole("radio", { checked: true })).toHaveCount(0);
  const send = steps.getByRole("button", { name: "Encrypt and contribute" });
  await expect(send).toBeDisabled();
  await expect(send).toHaveAccessibleDescription(/Pick the highest price/);
  await prices.nth(5).check();
  await expect(steps).toContainText("5.4286 USD per million tokens");
  await expect(send).toBeEnabled();
  await prices.nth(5).press("ArrowRight");
  await expect(steps).toContainText("5.7143 USD per million tokens");
  await expect(steps).toContainText("It confirms by itself");
  await fits(page);
  await picture(page, "open", (file) => info.outputPath(file));
});

test("each price is a target a thumb can hit on a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await visit(page, raise);
  const columns = page.getByTestId("contribute-steps").locator(".price-ladder__steps label");
  await expect(columns).toHaveCount(8, { timeout: 20_000 });
  for (const box of await columns.evaluateAll((all) => all.map((el) => el.getBoundingClientRect().toJSON()))) {
    expect(box.width).toBeGreaterThanOrEqual(24);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  // Only the drawn step is filled, so the eight prices still rise from left to right once one is picked.
  await columns.last().locator("input").check();
  const drawn = await columns.evaluateAll((all) => all.map((el) => ({
    column: getComputedStyle(el).backgroundColor,
    height: el.querySelector("span")!.getBoundingClientRect().height,
  })));
  expect(drawn.map((d) => d.column)).toEqual(Array(8).fill("rgba(0, 0, 0, 0)"));
  expect(drawn.every((d, i) => i === 0 || d.height > drawn[i - 1].height)).toBe(true);
});

test("an amount that would waste the one contribution cannot be sent", async ({ page }) => {
  await visit(page, raise, { limited: true });
  await expect(page.getByTestId("contribute-steps")).toBeVisible({ timeout: 20_000 });
  await connect(page);
  const steps = page.getByTestId("contribute-steps");
  const send = steps.getByRole("button", { name: "Encrypt and contribute" });
  // A price saved earlier is enough.
  await expect(steps.getByText("Price saved. Change it until you contribute.")).toBeVisible();
  await expect(send).toBeEnabled();
  await steps.locator("#contrib-amt").fill("1501");
  await expect(steps.getByText("Over the wallet limit of 1,500 USD. Lower the amount.").first()).toBeVisible();
  await expect(send).toBeDisabled();
  await steps.locator("#contrib-amt").fill("1500");
  await expect(send).toBeEnabled();
});

test("a wallet that contributed is not offered a second try or a new price", async ({ page }) => {
  await visit(page, raise, { limited: true, sent: true });
  await expect(page.getByTestId("contribute-steps")).toBeVisible({ timeout: 20_000 });
  await connect(page);
  const steps = page.getByTestId("contribute-steps");
  await expect(steps.getByRole("button", { name: "Contributed" })).toBeDisabled();
  await expect(steps.getByRole("radio").first()).toBeDisabled();
  await expect(steps.getByText("Price saved. It is final.")).toBeVisible();
  await expect(page.getByTestId("auto-finish")).toContainText("You are in. This page does the rest.");
});

test("while a raise settles, a wallet reads when its money would come back", async ({ page }, info) => {
  await visit(page, raise, { state: 1 });
  const next = page.getByTestId("raise-next-step");
  await expect(next).toContainText("Open the final price", { timeout: 20_000 });
  await expect(page.getByTestId("price-wait")).toContainText("your money comes back with the claim after launch");
  await fits(page);
  await picture(page, "closing", (file) => info.outputPath(file));
});

test("a launched raise shows the final price, the demand at it and one claim for everyone", async ({ page }, info) => {
  await visit(page, raise, { state: 4, level: 5, demand: 2_900_000_000n, sent: true });
  const status = page.getByTestId("raise-status");
  await expect(status).toContainText("5.4286", { timeout: 20_000 });
  await expect(page.getByTestId("price-demand")).toContainText("2,900 USD wanted this price, 2,714.285714 went in");
  await expect(page.getByTestId("raise-excess")).toContainText("185.714286 USD goes back");
  await expect(status.locator("[data-final]")).toHaveCount(1);
  await expect(page.getByTestId("privacy-cell-limit")).toHaveAttribute("data-access", "locked");
  await expect(page.locator("#claim-share")).toContainText("One claim pays tokens, money back, or both");
  await expect(page.locator("main")).not.toContainText("Verify my share balance");
  await fits(page);
  await picture(page, "launched", (file) => info.outputPath(file));
});

test("after the launch the page starts the claim by itself, and stops when it is told to", async ({ page }, info) => {
  await visit(page, raise, { state: 4, level: 5, demand: 2_900_000_000n, sent: true });
  await expect(page.getByTestId("raise-status")).toBeVisible({ timeout: 20_000 });
  await connect(page);
  const finish = page.getByTestId("auto-finish");
  await expect(finish).toHaveAttribute("data-step", "claim");
  // The chain here turns the claim down. It is not repeated until the visitor asks.
  await expect(finish.getByRole("button", { name: "Try again" })).toBeVisible({ timeout: 30_000 });
  await fits(page);
  await picture(page, "finish", (file) => info.outputPath(file));
  await finish.getByLabel("Finish it for me").uncheck();
  await expect(finish).toContainText("This page can claim for you.");
  await page.reload();
  await expect(finish).toContainText("This page can claim for you.", { timeout: 20_000 });
});

test("a raise where no price filled keeps everything sealed and offers refunds", async ({ page }) => {
  await visit(page, raise, { state: 2 });
  await expect(page.getByTestId("raise-next-step")).toContainText("No price was filled by enough wallets. Refunds are open.", { timeout: 20_000 });
  await expect(page.locator(".raise-total")).toContainText("Sealed");
});

test("Create offers hidden limits as a second way to price a raise", async ({ page }, info) => {
  await visit(page, "/create");
  const choice = page.getByTestId("pricing-choice");
  await expect(page.getByTestId("price-ladder")).toHaveCount(0);
  const limits = choice.getByRole("button", { name: "Hidden limits", exact: true });
  await limits.click();
  await expect(limits).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/pricing=limits/);
  await expect(page.getByTestId("create-summary").getByTestId("price-ladder")).toBeVisible();
  await expect(page.getByTestId("launch-target-switch")).toContainText("price-v0.1.0");
  await page.locator("#create-hardCap").fill("2010");
  await page.locator("#create-hardCap").blur();
  await expect(page.locator("#create-hardCap-help")).toContainText("at least 1% above");
  await page.locator("#create-hardCap").fill("3000");
  await fits(page);
  await picture(page, "create", (file) => info.outputPath(file));
  await limits.click();
  await expect(page.getByTestId("price-ladder")).toHaveCount(0);
});

test("a v3.3.0 raise looks as it did, without a word about price limits", async ({ page }) => {
  await visit(page, raise, { priced: false });
  const steps = page.getByTestId("contribute-steps");
  await expect(steps).toContainText("Contribute with one button", { timeout: 20_000 });
  await expect(page.getByTestId("price-ladder")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(/highest price/i);
});

// The same limits as e2e/hints.spec.ts holds the live pages to.
for (const [path, limit, state] of [[raise, 255, 0], [raise, 230, 4], ["/create?pricing=limits", 150, 0], ["/create", 150, 0]] as const) {
  test(`${path} in state ${state} keeps its visible text short`, async ({ page }) => {
    await visit(page, path, state === 4 ? { state, level: 5, demand: 2_900_000_000n } : {});
    await expect(page.locator("main h1, main h2").first()).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1_500);
    const { words, long } = await page.locator("main").evaluate((main: HTMLElement) => ({
      words: main.innerText.trim().split(/\s+/).length,
      long: [...main.querySelectorAll<HTMLElement>("p, li, dd, td")].filter((el) => !el.querySelector("p, li, dd, div"))
        .map((el) => el.innerText.trim()).filter((text) => text.split(/\s+/).length > 18),
    }));
    expect(long).toEqual([]);
    expect(words).toBeLessThanOrEqual(limit);
  });
}
