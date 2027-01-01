import { expect, test, type Page } from "@playwright/test";
import {
  decodeAbiParameters, decodeFunctionData, encodeAbiParameters, encodeEventTopics, encodeFunctionResult, multicall3Abi, parseTransaction, toFunctionSelector, zeroAddress, zeroHash, type Hex,
} from "viem";
import { LAUNCHER, answer, open, type Chain } from "../e2e-price/chain";
import { LAUNCHER_ABI, DEPLOYMENTS, PORTAL_ABI, PORTAL_ADDRESS, LAUNCHER_FACTORY_ADDRESS, TOKEN_IMPL_ADDRESS } from "../src/lib/contracts.ts";
import { FLAP_RAISE_CONFIG } from "../src/lib/create-request.ts";
import { tokenPredictor } from "../src/lib/flap-token.ts";

const CLAIM = toFunctionSelector("claim()");
const FEE = 5_000_000_000_000_000n;
const yes = encodeAbiParameters([{ type: "bool" }], [true]);
const no = encodeAbiParameters([{ type: "bool" }], [false]);

/** One raise on a chain that accepts transactions. Nothing reaches a network. */
async function visit(page: Page, path: string, chain: Partial<Chain> = {}) {
  const state = { ...open, priced: false, ...chain };
  const sent: Hex[] = [];
  const reply = (method: string, params: [{ to?: string; data?: Hex } & string]): unknown => {
    if (method === "eth_sendRawTransaction") { sent.push(params[0] as Hex); return `0x${"a".repeat(64)}`; }
    if (method === "eth_gasPrice" || method === "eth_maxPriorityFeePerGas") return "0x5f5e100";
    if (method === "eth_estimateGas") return "0x100000";
    if (method === "eth_getTransactionReceipt") {
      const created = encodeEventTopics({
        abi: [{ type: "event", name: "ConfidentialLauncherCreated", inputs: [
          { name: "factory", type: "address", indexed: true }, { name: "launcher", type: "address", indexed: true },
          { name: "creator", type: "address", indexed: true }, { name: "launchSalt", type: "bytes32" },
        ] }], args: { factory: LAUNCHER_FACTORY_ADDRESS as Hex, launcher: LAUNCHER, creator: LAUNCHER },
      });
      const at = { transactionHash: params[0], blockHash: zeroHash, blockNumber: "0x4", transactionIndex: "0x0" };
      return { ...at, status: "0x1", type: "0x0", from: zeroAddress, to: PORTAL_ADDRESS, contractAddress: null, cumulativeGasUsed: "0x1", gasUsed: "0x1",
        effectiveGasPrice: "0x1", logsBloom: `0x${"0".repeat(512)}`, logs: [{ ...at, address: LAUNCHER_FACTORY_ADDRESS, topics: created, data: zeroHash, logIndex: "0x0", removed: false }] };
    }
    if (method === "eth_call") {
      const { data = "0x" } = params[0];
      // The browser bundles its reads, so each one inside the bundle is answered on its own.
      if (data.startsWith(toFunctionSelector("aggregate3((address,bool,bytes)[])"))) {
        const calls = decodeFunctionData({ abi: multicall3Abi, data }).args![0] as readonly { target: string; callData: Hex }[];
        const result = calls.map(({ target, callData }) => {
          const returnData = reply("eth_call", [{ to: target, data: callData } as never]) as Hex;
          return { success: returnData !== "0x", returnData };
        });
        return encodeFunctionResult({ abi: multicall3Abi, functionName: "aggregate3", result });
      }
      if (data.startsWith(CLAIM) || data.startsWith(toFunctionSelector("refund()"))) return "0x";
      if (data.startsWith(toFunctionSelector("newLauncher(address,bytes)"))) return encodeAbiParameters([{ type: "address" }], [LAUNCHER]);
      if (data.startsWith(toFunctionSelector("SALT_LOCK_FEE()"))) return encodeAbiParameters([{ type: "uint256" }], [FEE]);
      if (data.startsWith(toFunctionSelector("hasContributed(address)"))) return state.sent ? yes : no;
      if (data.startsWith(toFunctionSelector("claimed(address)"))) return sent.length ? yes : no;
      if (data.startsWith(toFunctionSelector("refunded(address)"))) return no;
    }
    return answer(state, { method, params }) ?? null;
  };
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.method() !== "POST") return new URL(request.url()).hostname === "127.0.0.1" ? route.continue() : route.abort();
    let body: unknown;
    try { body = request.postDataJSON(); } catch { return route.abort(); }
    const replies = ([body].flat() as { id: number; method: string; params: never }[])
      .map(({ id, method, params }) => ({ jsonrpc: "2.0", id, result: reply(method, params) }));
    return route.fulfill({ json: Array.isArray(body) ? replies : replies[0] });
  });
  await page.goto(path);
  return sent;
}

const flap = (page: Page) => page.getByTestId("flap-page");
async function connect(page: Page) {
  await flap(page).getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("dialog", { name: "Connect wallet" }).getByRole("button", { name: "Use a temporary wallet" }).click();
  await expect(page.getByRole("button", { name: /^Wallet 0x/ })).toBeVisible();
}

test("a raise created on the Flap form reaches Flap's Portal with every setting the visitor typed", async ({ page }) => {
  const sent = await visit(page, "/flap");
  const form = flap(page);
  await form.getByLabel("Token name").fill("Quiet Crowd");
  await form.getByLabel("Token symbol").fill("QUIET");
  await form.getByLabel("Maximum raise").fill("3000.5");
  await form.getByLabel("Open for").fill("2");
  await form.getByLabel("Unit of time").selectOption("days");
  await form.getByText("Auditor and creator share").click();
  await form.getByLabel("Auditor wallet").fill(`0x${"d".repeat(40)}`);
  await form.getByLabel("Creator share (%)").fill("12.5");
  await form.getByRole("button", { name: "Review" }).click();
  await expect(form.getByRole("heading", { name: "Check your raise" })).toBeFocused();
  await expect(form).toContainText("Quiet Crowd (QUIET)");
  await expect(form).toContainText("3,000.5 USD");
  await expect(form).toContainText("12.5%, released over 365 days");
  await connect(page);
  await form.getByRole("button", { name: "Prepare token address" }).click();
  await expect(form).toContainText("0.005 tBNB", { timeout: 30_000 });
  expect(sent).toEqual([]);
  await form.getByRole("button", { name: "Create raise" }).click();
  await expect(form.getByRole("status")).toContainText("Done");
  await expect(form.getByRole("heading", { name: "Your raise is open" })).toBeVisible();

  expect(sent).toHaveLength(1);
  const { to, value, data } = parseTransaction(sent[0]);
  expect([to!.toLowerCase(), value]).toEqual([PORTAL_ADDRESS.toLowerCase(), FEE]);
  const { functionName, args } = decodeFunctionData({ abi: PORTAL_ABI, data: data! });
  expect(functionName).toBe("newLauncher");
  expect(args![0]).toBe(LAUNCHER_FACTORY_ADDRESS);
  const [{ salt, ...config }] = decodeAbiParameters(FLAP_RAISE_CONFIG, args![1] as Hex);
  expect(tokenPredictor(PORTAL_ADDRESS, TOKEN_IMPL_ADDRESS)(salt)).toMatch(/7777$/);
  expect(config).toEqual({
    name: "Quiet Crowd", symbol: "QUIET", meta: "ipfs://cipherraise-raise", minRaise: 2000_000000n, hardCap: 3000_500000n, walletCap: 1500_000000n,
    saleDuration: 172_800, quoteAdapter: DEPLOYMENTS.cipherraise.erc20QuoteAdapter, vaultFactory: DEPLOYMENTS.cipherraise.crowdTaxVaultFactory,
    auditor: "0xDDdDddDdDdddDDddDDddDDDDdDdDDdDDdDDDDDDd", creatorBps: 1250, vestingDuration: 31_536_000, minContributors: 3,
  });
  await form.getByRole("button", { name: "Open the raise" }).click();
  await expect(page).toHaveURL(new RegExp(`/flap/${LAUNCHER}$`, "i"));
  await expect(flap(page)).toContainText("Encrypted");
});

test("the form names each field the contract would refuse and sends nothing", async ({ page }) => {
  const sent = await visit(page, "/flap");
  const form = flap(page);
  await form.getByLabel("Token symbol").fill("字".repeat(11));
  await form.getByLabel("Minimum raise").fill("100");
  await form.getByLabel("Maximum per wallet").fill("9000");
  await form.getByLabel("Minimum wallets").fill("1");
  await form.getByLabel("Open for").fill("0");
  await form.getByRole("button", { name: "Review" }).click();
  for (const [label, problem] of [["Token name", "Enter a name."], ["Token symbol", /up to 32/], ["Minimum raise", /at least 1,950 USD/],
    ["Maximum per wallet", /cannot be above/], ["Minimum wallets", /2 or more/], ["Open for", /1 minute and 30 days/]] as const) {
    await expect(form.getByLabel(label)).toHaveAttribute("aria-invalid", "true");
    await expect(form.getByLabel(label)).toHaveAccessibleDescription(problem);
  }
  await expect(form.getByRole("button", { name: "Review" })).toBeVisible();
  await expect(form.getByLabel("Token name")).toBeFocused();
  expect(sent).toEqual([]);
});

test("a wrong field in the closed optional part is opened and focused", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page, "/flap");
  const form = flap(page);
  await form.getByLabel("Token name").fill("Quiet Crowd");
  await form.getByLabel("Token symbol").fill("QUIET");
  await form.getByText("Auditor and creator share").click();
  await form.getByLabel("Auditor wallet").fill("0x12");
  await form.getByText("Auditor and creator share").click();
  await expect(form.getByLabel("Auditor wallet")).toBeHidden();
  await form.getByRole("button", { name: "Review" }).click();
  await expect(form.getByLabel("Auditor wallet")).toBeFocused();
  await expect(form.getByLabel("Auditor wallet")).toBeInViewport({ ratio: 1 });
  // Going back from the review keeps what was typed and starts at the top of the form.
  await form.getByLabel("Auditor wallet").fill("");
  await form.getByRole("button", { name: "Review" }).click();
  await expect(form.getByRole("heading", { name: "Check your raise" })).toBeInViewport({ ratio: 1 });
  await form.getByRole("button", { name: "Edit" }).click();
  await expect(form.getByRole("heading", { name: "Create a raise" })).toBeFocused();
  await expect(form.getByLabel("Token name")).toHaveValue("Quiet Crowd");
});

test("the title says the stage and the next line says what a visitor can do", async ({ page }) => {
  for (const [state, title, next] of [
    [0, "Open", /can join until the deadline/], [1, "Checking the minimums", /total never opens/], [3, "Minimums met, launching", /Anyone can launch/],
    [4, "Launched", /claim their tokens/], [2, "Refunds open", /take their money back/],
  ] as const) {
    await visit(page, `/flap/${LAUNCHER}`, { state, demand: state === 4 ? 2500_000000n : 0n });
    await expect(flap(page).getByRole("heading", { name: title, exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(flap(page)).toContainText(next);
    await expect(flap(page)).toContainText("0x3333…3333");
  }
});

test("an open raise says how long is left and gives the address to contribute at, ready to copy", async ({ page }) => {
  await visit(page, `/flap/${LAUNCHER}`);
  const address = flap(page).getByRole("textbox", { name: "Contribute on our site" });
  await expect(address).toHaveValue(`cipherraise.vercel.app/raise/${LAUNCHER}`, { timeout: 20_000 });
  await expect(address).toHaveAccessibleDescription(/Your browser encrypts the amount/);
  expect(await address.evaluate(el => el.scrollWidth <= el.clientWidth), "the whole address fits on a desktop").toBe(true);
  await address.click();
  expect(await address.evaluate((el: HTMLInputElement) => el.selectionEnd! - el.selectionStart!)).toBe(`cipherraise.vercel.app/raise/${LAUNCHER}`.length);
  await expect(flap(page)).toContainText(/UTC \((1 day|2[34] hours) left\)/);
  await expect(page.getByRole("link", { name: "Contribute to this raise" })).toHaveAttribute("href", `/raise/${LAUNCHER}`);
});

test("a wallet that joined an open raise sees that it is in", async ({ page }) => {
  await visit(page, `/flap/${LAUNCHER}`, { sent: true });
  await expect(flap(page).getByRole("heading", { name: "Open", exact: true })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Connect testnet" }).click();
  await page.getByRole("dialog", { name: "Connect wallet" }).getByRole("button", { name: "Use a temporary wallet" }).click();
  await expect(flap(page)).toContainText("This wallet has joined");
});

test("the total is cut to cents and never rounded up", async ({ page }) => {
  await visit(page, `/flap/${LAUNCHER}`, { state: 4, demand: 2571_459957n });
  await expect(flap(page)).toContainText("2,571.45 USD", { timeout: 20_000 });
});

test("a wallet that joined claims its tokens, and the button does not come back", async ({ page }) => {
  const sent = await visit(page, `/flap/${LAUNCHER}`, { state: 4, demand: 2500_000000n, sent: true });
  const raise = flap(page);
  await expect(raise).toContainText("2,500 USD", { timeout: 20_000 });
  await connect(page);
  await raise.getByRole("button", { name: "Claim tokens" }).click();
  await expect(raise).toContainText("Others can see that you claimed");
  expect(sent).toEqual([]);
  await raise.getByRole("button", { name: "Confirm in wallet" }).click();
  await expect(raise).toContainText("This wallet has claimed its tokens");
  await expect(raise.getByRole("button", { name: "Claim tokens" })).toHaveCount(0);
  expect(sent).toHaveLength(1);
  const { to, value, data } = parseTransaction(sent[0]);
  expect([to, value ?? 0n]).toEqual([LAUNCHER, 0n]);
  expect(decodeFunctionData({ abi: LAUNCHER_ABI, data: data! }).functionName).toBe("claim");
});

test("a wallet that sent nothing is told so and gets no claim button", async ({ page }) => {
  await visit(page, `/flap/${LAUNCHER}`, { state: 4, demand: 2500_000000n });
  await connect(page);
  await expect(flap(page)).toContainText("This wallet sent nothing to this raise");
  await expect(flap(page).getByRole("button", { name: "Claim tokens" })).toHaveCount(0);
});

test("a failed raise shows no total and offers the refund", async ({ page }) => {
  await visit(page, `/flap/${LAUNCHER}`, { state: 2, sent: true });
  await expect(flap(page)).toContainText("Never opened", { timeout: 20_000 });
  await connect(page);
  await expect(flap(page).getByRole("button", { name: "Get refund" })).toBeVisible();
});

test("both pages fit every width in each language, and say Flap has not published them", async ({ page }, info) => {
  for (const [name, path] of [["create", "/flap"], ["raise", `/flap/${LAUNCHER}`]] as const) {
    await visit(page, path);
    await expect(page.locator("main")).toContainText("not on Flap yet");
    for (const [language, title] of [["zh", /创建募资|最低募资额/], ["ko", /모금 만들기|최소 모금액/], ["en", /Create a raise|Minimum raise/]] as const) {
      await page.getByRole("combobox", { name: "Language" }).selectOption(language);
      await expect(flap(page)).toContainText(title, { timeout: 20_000 });
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `${path} ${language} at ${width}`).toBeLessThanOrEqual(width);
        if (width === 390 || width === 1440) await page.screenshot({ path: info.outputPath(`${name}-${language}-${width}.png`), fullPage: true, animations: "disabled" });
      }
    }
  }
});

test("an address that is not one of our raises is not shown as one", async ({ page }) => {
  await visit(page, `/flap/${LAUNCHER}`, { priced: true });
  await expect(flap(page)).toContainText("could not be read", { timeout: 20_000 });
  await page.goto("/flap/nonsense");
  await expect(page).toHaveURL(/\/flap$/);
});
