import { expect, test } from "@playwright/test";
import { decodeFunctionData, decodeFunctionResult, encodeFunctionResult, multicall3Abi, toFunctionSelector, type Hex } from "viem";
import open from "../src/data/open-raise.json" with { type: "json" };
import record from "../src/data/guest-raise.json" with { type: "json" };

/** A guest raise a scripted wallet of ours took from start to claim on 24 Dec 2026. */
const LAUNCHED = "0x9DcE5AC82ffF6292c385564945944b82882B97d2";
/** The contract of ours that made it, whether or not the page still uses it. */
const guest = [record, ...(record.previous as typeof record[])].find(({ priced }) => !priced)!;

for (const width of [320, 390, 1440]) {
  test(`the home page leads one visitor to a guest raise at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    const start = page.locator(".hero-actions").getByRole("link", { name: "Start a guest raise" });
    await expect(start).toBeInViewport({ ratio: 1 });
    await start.click();
    await expect(page).toHaveURL("/guest");
    await expect(page.getByRole("heading", { name: "Guest raise", exact: true })).toBeVisible();
    // Said before anything can be started, not after.
    await expect(page.getByText("Two of the three wallets are ours")).toBeVisible();
    await expect(page.locator(".guest-steps > li")).toHaveCount(3);
    const steps = page.locator(".guest-steps");
    await expect(steps.getByRole("button", { name: "Start a guest raise" })).toBeEnabled();
    await expect(steps.getByRole("button", { name: "Connect testnet wallet" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: testInfo.outputPath(`guest-${width}.png`), animations: "disabled", fullPage: true });
  });
}

test("a guest raise does not start with an amount over the limit, and the button says why", async ({ page }) => {
  await page.goto("/guest");
  const start = page.locator(".guest-steps").getByRole("button", { name: "Start a guest raise" });
  await expect(start).toBeEnabled();
  await page.locator("#guest-amount").fill("9000");
  await expect(start).toBeDisabled();
  await expect(start).toHaveAccessibleDescription(/limit is/);
});

for (const width of [320, 1440]) {
  test(`a guest raise names both of our wallets at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/raise/${LAUNCHED}`);
    const guide = page.getByTestId("guest-guide");
    await expect(guide).toContainText("Guest raise: two of the three wallets are ours", { timeout: 20_000 });
    for (const filler of guest.fillers) await expect(guide.locator(`a[href$="${filler}"]`)).toBeVisible();
    await expect(guide).toHaveAttribute("data-step", "over");
    await expect(guide.getByRole("link", { name: "Start a guest raise" })).toHaveAttribute("href", "/guest");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: testInfo.outputPath(`raise-${width}.png`), animations: "disabled" });
  });
}

test("other raises carry no guest label", async ({ page }) => {
  await page.goto(`/raise/${open.launcher}`);
  await expect(page.getByTestId("raise-status")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("guest-guide")).toHaveCount(0);
});

test("a guest raise stuck behind Zama says so instead of promising two minutes", async ({ page }, testInfo) => {
  // The recorded raise, answered as if it were still closing with this visitor's amount in it. Its sale ended long ago.
  const answers: Record<string, Hex> = {
    [toFunctionSelector("function state()")]: `0x${"1".padStart(64, "0")}`,
    [toFunctionSelector("function contributions(address)")]: `0x${"abc".padStart(64, "0")}`,
  };
  const answerFor = (to: string | undefined, data: Hex) => to?.toLowerCase() === LAUNCHED.toLowerCase() ? answers[data.slice(0, 10)] : undefined;
  const aggregate3 = { abi: multicall3Abi, functionName: "aggregate3" } as const;
  type Call = { id: number; method: string; params?: [{ to?: string; data?: Hex }] };
  await page.route(/bsc-testnet/, async (route) => {
    const sent = route.request().postDataJSON() as Call | Call[] | null;
    const response = await route.fetch();
    if (!sent) return route.fulfill({ response });
    const received = await response.json();
    for (const reply of [received].flat()) {
      const call = [sent].flat().find(({ id }) => id === reply.id);
      const { to, data } = call?.params?.[0] ?? {};
      if (call?.method !== "eth_call" || !data || !reply.result) continue;
      const answer = answerFor(to, data);
      if (answer) reply.result = answer;
      // The page groups its reads into one Multicall3 request.
      if (!data.startsWith(toFunctionSelector("function aggregate3((address,bool,bytes)[])"))) continue;
      const [reads] = decodeFunctionData({ abi: multicall3Abi, data }).args;
      const results = decodeFunctionResult({ ...aggregate3, data: reply.result });
      const result = results.map((r, i) => {
        const swapped = answerFor(reads[i].target, reads[i].callData);
        return swapped ? { success: true, returnData: swapped } : r;
      });
      reply.result = encodeFunctionResult({ ...aggregate3, result });
    }
    await route.fulfill({ response, json: received });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/create");
  await page.getByRole("button", { name: "Connect testnet", exact: true }).click();
  await page.getByRole("dialog", { name: "Connect wallet" }).getByRole("button", { name: "Use a temporary wallet" }).click();
  await expect(page.getByRole("button", { name: /^Disconnect wallet 0x/ })).toBeVisible();
  await page.goto(`/raise/${LAUNCHED}`);
  const guide = page.getByTestId("guest-guide");
  await expect(guide).toHaveAttribute("data-step", "slow", { timeout: 20_000 });
  await expect(guide.getByRole("status")).toContainText("Zama's testnet service seems slow");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: testInfo.outputPath("slow-390.png"), animations: "disabled" });
});
