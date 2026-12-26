import { expect, test, type Page } from "@playwright/test";
import { decodeFunctionData, decodeFunctionResult, encodeAbiParameters, encodeFunctionResult, multicall3Abi, toFunctionSelector, type Hex } from "viem";
import { privateKeyToAddress } from "viem/accounts";
import run from "../src/data/flap-run-23.json" with { type: "json" };

// A real launched raise and one of its real contributors. Only the answers named in `Answers` are replaced on the way.
const LAUNCHER = run.launcher;
const OWNER = run.wallets[0];
const SHARED = `/shared/${LAUNCHER}/${OWNER}`;
const EXPIRY = toFunctionSelector("getUserDecryptionDelegationExpirationDate(address,address,address)");
const AUDITOR = toFunctionSelector("auditor()");
const CONTRIBUTIONS = toFunctionSelector("contributions(address)");
const AGGREGATE = toFunctionSelector("aggregate3((address,bool,bytes)[])");
const word = (value: bigint) => encodeAbiParameters([{ type: "uint256" }], [value]);

type Answers = { expiry?: bigint; auditor?: Hex; contribution?: bigint };

async function answer(page: Page, answers: Answers) {
  const forged = (data: Hex): Hex | undefined => {
    if (data.startsWith(EXPIRY) && answers.expiry !== undefined) return word(answers.expiry);
    if (data.startsWith(AUDITOR) && answers.auditor) return word(BigInt(answers.auditor));
    if (data.startsWith(CONTRIBUTIONS) && answers.contribution !== undefined) return word(answers.contribution);
  };
  await page.route("**/*", async route => {
    const raw = route.request().method() === "POST" ? route.request().postData() : null;
    if (!raw?.includes('"eth_call"')) return route.fallback();
    const response = await route.fetch();
    const body = await response.json();
    const asked = [JSON.parse(raw)].flat() as { id: number; method: string; params: [{ data: Hex }] }[];
    for (const reply of [body].flat() as { id: number; result?: Hex; error?: unknown }[]) {
      const data = asked.find(call => call.id === reply.id && call.method === "eth_call")?.params[0].data;
      if (!data) continue;
      const alone = forged(data);
      if (alone) { reply.result = alone; delete reply.error; }
      if (!data.startsWith(AGGREGATE) || !reply.result) continue;
      const calls = decodeFunctionData({ abi: multicall3Abi, data }).args![0] as readonly { callData: Hex }[];
      const results = decodeFunctionResult({ abi: multicall3Abi, functionName: "aggregate3", data: reply.result }) as readonly { success: boolean; returnData: Hex }[];
      reply.result = encodeFunctionResult({
        abi: multicall3Abi, functionName: "aggregate3",
        result: results.map((result, i) => {
          const value = forged(calls[i].callData);
          return value ? { success: true, returnData: value } : result;
        }),
      });
    }
    await route.fulfill({ response, json: body });
  });
}

// A read can still be on its way when a test ends.
test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" }));

async function connectTemporaryWallet(page: Page) {
  await page.getByRole("button", { name: "Connect testnet", exact: true }).click();
  await page.getByRole("dialog", { name: "Connect wallet" }).getByRole("button", { name: "Use a temporary wallet" }).click();
  const button = page.getByRole("button", { name: /^Disconnect wallet 0x/ });
  await expect(button).toBeVisible();
}

const inDays = (days: number) => BigInt(Math.floor(Date.now() / 1000) + days * 86_400);
const card = (page: Page) => page.getByTestId("shared-amount");

test("a visitor sees whose amount it is and no amount", async ({ page }) => {
  await page.goto(SHARED);
  await expect(card(page)).toContainText(run.name, { timeout: 20_000 });
  await expect(card(page).getByRole("link", { name: OWNER })).toBeVisible();
  await expect(card(page)).toContainText("Encrypted");
  await expect(card(page).getByRole("button", { name: "Connect testnet" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Decrypt this amount" })).toBeDisabled();
});

test("a wallet nobody shared with is told so", async ({ page }) => {
  await page.goto(SHARED);
  await connectTemporaryWallet(page);
  await expect(card(page)).toContainText("Not shared with this wallet", { timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Decrypt this amount" })).toBeDisabled();
});

test("a share that ended shows when it ended", async ({ page }) => {
  await answer(page, { expiry: 1_766_700_000n });
  await page.goto(SHARED);
  await connectTemporaryWallet(page);
  await expect(card(page)).toContainText("Sharing ended", { timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Decrypt this amount" })).toBeDisabled();
});

for (const width of [320, 1440]) {
  test(`an active share shows its end date and still hides the amount until the viewer signs at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await answer(page, { expiry: inDays(7) });
    await page.goto(SHARED);
    await connectTemporaryWallet(page);
    await expect(card(page)).toContainText("Shared with you until", { timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Decrypt this amount" })).toBeEnabled();
    await expect(card(page)).toContainText("Encrypted");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const [address, box] = await Promise.all([card(page).getByRole("link", { name: OWNER }).locator("span").boundingBox(), card(page).boundingBox()]);
    expect(address!.x + address!.width).toBeLessThanOrEqual(box!.x + box!.width);
    await page.screenshot({ path: testInfo.outputPath(`shared-${width}.png`), animations: "disabled" });
  });
}

test("a wallet that did not contribute has nothing to show", async ({ page }) => {
  await page.goto(`/shared/${LAUNCHER}/0x000000000000000000000000000000000000dEaD`);
  await expect(page.getByText("This wallet has no contribution in this raise.")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Decrypt this amount" })).toHaveCount(0);
});

test("a wrong link explains itself", async ({ page }) => {
  await page.goto(`/shared/${LAUNCHER}/0x1234`);
  await expect(page.getByText("This link is incomplete.")).toBeVisible();
  await page.goto(`/shared/${OWNER}/${OWNER}`);
  await expect(page.getByRole("alert")).toContainText("not a CipherRaise contract", { timeout: 20_000 });
});

test("a contributor can open Share my amount, and a bad address never reaches the wallet", async ({ page }, testInfo) => {
  // The temporary wallet did not join this raise, so its contribution record is replaced.
  await answer(page, { contribution: 1n });
  await page.goto(`/raise/${LAUNCHER}`);
  await connectTemporaryWallet(page);
  const panel = page.getByTestId("share-amount");
  await panel.getByText("Share my amount").click({ timeout: 20_000 });
  const share = panel.getByRole("button", { name: "Share", exact: true });
  await expect(share).toBeDisabled();
  const input = panel.getByRole("textbox", { name: "Wallet that can see it" });
  await input.fill("0x1234");
  await expect(share).toHaveAccessibleDescription(/40 characters/);
  await input.fill(OWNER);
  await expect(share).toBeEnabled({ timeout: 20_000 });
  await expect(panel.getByRole("combobox", { name: "For" })).toHaveValue("7");
  await page.screenshot({ path: testInfo.outputPath("share.png"), animations: "disabled" });
});

test("a share that is active offers the link and a way to stop", async ({ page }) => {
  await answer(page, { contribution: 1n, expiry: inDays(1) });
  await page.goto(`/raise/${LAUNCHER}`);
  await connectTemporaryWallet(page);
  const panel = page.getByTestId("share-amount");
  await panel.getByText("Share my amount").click({ timeout: 20_000 });
  await panel.getByRole("textbox", { name: "Wallet that can see it" }).fill(OWNER);
  await expect(panel).toContainText("Shared until", { timeout: 20_000 });
  await expect(panel.getByRole("button", { name: "Copy link" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Stop sharing" })).toBeEnabled();
  await expect(panel.getByRole("button", { name: "Share", exact: true })).toHaveCount(0);
});

test("a wallet with no contribution is not offered sharing", async ({ page }) => {
  await answer(page, { contribution: 0n });
  await page.goto(`/raise/${LAUNCHER}`);
  await connectTemporaryWallet(page);
  await expect(page.getByTestId("my-amount")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("share-amount")).toHaveCount(0);
});

test("the named auditor cannot pass on everyone's amounts", async ({ page }) => {
  // A throwaway key, so the test knows the connected address before the page loads.
  const key: Hex = `0x${"1".repeat(64)}`;
  await page.addInitScript(value => {
    localStorage.setItem("cipherraise.temporary-wallet", value);
  }, key);
  await answer(page, { contribution: 1n, auditor: privateKeyToAddress(key) });
  await page.goto(`/raise/${LAUNCHER}`);
  await connectTemporaryWallet(page);
  const panel = page.getByTestId("share-amount");
  await panel.getByText("Share my amount").click({ timeout: 20_000 });
  await panel.getByRole("textbox", { name: "Wallet that can see it" }).fill(OWNER);
  await expect(panel.getByRole("button", { name: "Share", exact: true })).toHaveAccessibleDescription(/every contributor/);
});
