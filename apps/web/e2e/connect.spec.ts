import { expect, test, type Page } from "@playwright/test";
import { decodeFunctionData, encodeAbiParameters, encodeFunctionResult, multicall3Abi, parseEther, toFunctionSelector, zeroAddress, zeroHash, type AbiParameter, type Hex } from "viem";
import {
  ADAPTER_ABI, CQUOTE_ABI, DEPLOYMENTS, ERC20_ABI, ERC20_ADAPTER_ADDRESS, LAUNCHER_ABI, LAUNCHER_FACTORY_ADDRESS, NATIVE_ADAPTER_ADDRESS, PORTAL_ABI,
  PORTAL_ADDRESS, VERIFIED_E2E_RUN1, WBNB_ADDRESS,
} from "../src/lib/contracts";
import { OPENFOUR_FACTORY_ABI, OPENFOUR_FACTORY_ADDRESS } from "../src/lib/openfour";

const connect = (page: Page) => page.getByRole("button", { name: "Connect testnet", exact: true });
const dialog = (page: Page) => page.getByRole("dialog", { name: "Connect wallet" });

function installWallet(page: Page, mode: "retry" | "multiple" | "wrong-chain" | "preflight" | "settle" | "late") {
  return page.addInitScript((mode) => {
    function provider(digit: string) {
      let rejected = false;
      let connected = mode === "settle" && sessionStorage.getItem("connected") === "true";
      let chain = connected ? "0x61" : "0x1";
      const accounts = [`0x${digit.repeat(40)}`];
      return {
        on() {},
        removeListener() {},
        async request({ method, params }: { method: string; params?: { chainId: string; data?: string }[] }) {
          if (method === "eth_sendTransaction") {
            if (mode === "settle") {
              const writes = [...JSON.parse(sessionStorage.getItem("writes") ?? "[]"), params![0].data];
              sessionStorage.setItem("writes", JSON.stringify(writes));
              return `0x${(8 + writes.length).toString(16).repeat(64)}`;
            }
            document.body.dataset.walletWrite = "true";
            throw { code: 4001, message: "User rejected the request" };
          }
          if (method === "eth_accounts") return connected ? accounts : [];
          if (method === "eth_chainId") return chain;
          if (method === "eth_requestAccounts") {
            if (mode === "retry" && !rejected) {
              rejected = true;
              throw { code: 4001, message: "User rejected the request" };
            }
            connected = true;
            if (mode === "settle") sessionStorage.setItem("connected", "true");
            return accounts;
          }
          if (method === "wallet_switchEthereumChain") {
            if (mode === "wrong-chain" && !rejected) {
              rejected = true;
              throw { code: -32603, message: "Switch not available" };
            }
            chain = params![0].chainId;
            return null;
          }
          throw { code: 4200, message: "Unsupported method" };
        },
      };
    }
    const first = provider("1");
    if (mode === "late") {
      window.addEventListener("test:inject", () => {
        Object.assign(window, { ethereum: first });
        window.dispatchEvent(new Event("ethereum#initialized"));
      });
      return;
    }
    Object.assign(window, { ethereum: first });
    if (mode !== "multiple") return;
    const second = provider("2");
    window.addEventListener("eip6963:requestProvider", () => {
      [first, second].forEach((provider, index) => {
        const info = { name: `Wallet ${index}`, rdns: `test.wallet${index}`, uuid: crypto.randomUUID(), icon: "data:," };
        window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: { info, provider } }));
      });
    });
  }, mode);
}

async function mockRaise(page: Page, funding = false, untrusted = false) {
  const launcher = `0x${"3".repeat(40)}`;
  const hash = `0x${"9".repeat(64)}`;
  const sender = `0x${"1".repeat(40)}`;
  const original = { hash, from: sender, to: launcher, nonce: "0x0", input: toFunctionSelector("close()"), value: "0x0", type: "0x0" };
  const replacement = { ...original, hash: `0x${"7".repeat(64)}`, blockNumber: "0x4" };
  const chain = { state: 0, mined: funding, balance: 0n, allowance: 0n, dropped: false, gas: parseEther("0.1") };
  const abi = [...LAUNCHER_ABI, ...ADAPTER_ABI, ...ERC20_ABI, ...CQUOTE_ABI.filter(f => f.type === "function" && f.name === "confidentialBalanceOf"), ...PORTAL_ABI.filter(f => f.type === "function" && f.name === "getLauncher"),
    ...OPENFOUR_FACTORY_ABI.filter(f => f.type === "function" && f.name === "isLauncher")];
  function read(data: Hex) {
    if (data.startsWith(toFunctionSelector("getEthBalance(address)"))) return encodeAbiParameters([{ type: "uint256" }], [chain.gas]);
    let functionName: string;
    try {
      ({ functionName } = decodeFunctionData({ abi, data }));
    } catch {
      // A read these tests do not depend on, such as the version of Zama's contract before an encryption.
      return "0x";
    }
    const values = {
      version: "v3.0.0", name: "Test raise", symbol: "USD", meta: "", state: chain.state,
      minRaise: 2000_000000n, hardCap: 3000_000000n, walletCap: funding ? 2_000000n : 1500_000000n,
      saleDeadline: funding ? 2000n : 1000n, closedAt: 1001n, CLOSE_TIMEOUT: 604800n, isNative: funding,
      isLauncher: false,
      getLauncher: { launcherFactory: untrusted ? zeroAddress : LAUNCHER_FACTORY_ADDRESS },
      quoteAdapter: funding ? NATIVE_ADAPTER_ADDRESS : ERC20_ADAPTER_ADDRESS,
      cQuote: funding ? DEPLOYMENTS.cipherraise.confidentialWbnbToken : DEPLOYMENTS.cipherraise.confidentialQuoteToken,
      // This wallet has not contributed.
      contributions: zeroHash, confidentialBalanceOf: zeroHash,
      underlyingToken: funding ? WBNB_ADDRESS : DEPLOYMENTS.flap.quoteUsd, balanceOf: chain.balance, allowance: chain.allowance,
    };
    const outputs: readonly AbiParameter[] = abi.find(f => f.name === functionName)!.outputs;
    const result = values[functionName as keyof typeof values] ?? (outputs[0].type === "address" ? zeroAddress : 0n);
    return encodeAbiParameters(outputs, [result]);
  }
  await installWallet(page, "settle");
  await page.route("**/*", async route => {
    if (route.request().method() !== "POST") return route.continue();
    const { id, method, params } = route.request().postDataJSON();
    const reply = (result: unknown) => route.fulfill({ json: { jsonrpc: "2.0", id, result } });
    if (method === "eth_call") {
      const data = params[0].data;
      if (!data.startsWith(toFunctionSelector("aggregate3((address,bool,bytes)[])"))) return reply(read(data));
      const batch = decodeFunctionData({ abi: multicall3Abi, data });
      if (batch.functionName !== "aggregate3") throw new Error("Unexpected batch");
      const result = batch.args[0].map(({ callData }) => ({ success: true, returnData: read(callData) }));
      return reply(encodeFunctionResult({ abi: multicall3Abi, functionName: "aggregate3", result }));
    }
    if (method === "eth_getBlockByNumber") return reply({ timestamp: "0x400", number: "0x4", transactions: [] });
    if (method === "eth_getTransactionReceipt") {
      if (chain.dropped && params[0] === hash) return reply(null);
      if (!chain.mined) return reply(null);
      if (funding && params[0] === hash) chain.balance = parseEther("2");
      if (funding && params[0] === `0x${"a".repeat(64)}`) chain.allowance = chain.balance;
      return reply({ status: "0x1", transactionHash: params[0], blockNumber: "0x4", logs: [], type: "0x0" });
    }
    if (method === "eth_getTransactionByHash") return reply(chain.dropped ? null : { ...original, blockNumber: null });
    if (method === "eth_getTransactionBySenderAndNonce") {
      expect(params).toEqual([sender, "0x0"]);
      return reply(chain.dropped ? replacement : original);
    }
    if (method === "eth_blockNumber") return reply(chain.mined ? "0x4" : "0x3");
    if (method === "eth_chainId") return reply("0x61");
    if (method === "eth_getTransactionCount") return reply("0x2");
    return route.abort();
  });
  await page.goto(`/raise/${launcher}`);
  await connect(page).click();
  const close = page.getByRole("button", { name: "Close raise", exact: true });
  if (!funding && !untrusted) await expect(close).toBeEnabled();
  return { close, chain, hash, replacement };
}

for (const kind of ["speed-up", "cancel", "different call", "different value"] as const) {
  test(`Close after reload with a dropped original hash: ${kind}`, async ({ page }) => {
    const { close, chain, replacement } = await mockRaise(page);
    await close.click();
    const evidence = page.getByRole("region", { name: "Close evidence" });
    await expect(evidence).toContainText("pending");
    await expect.poll(() => page.evaluate(() => {
      const key = Object.keys(sessionStorage).find(k => k.startsWith("cipherraise:97:"))!;
      return JSON.parse(sessionStorage[key])[0].identity?.nonce;
    })).toBe(0);
    if (kind === "cancel") Object.assign(replacement, { to: replacement.from, input: "0x" });
    if (kind === "different call") replacement.input = toFunctionSelector("launch()");
    if (kind === "different value") replacement.value = "0x1";
    chain.dropped = true;
    chain.mined = true;
    if (kind === "speed-up") chain.state = 1;
    await page.reload();
    const confirmed = kind === "speed-up";
    await expect(evidence).toContainText(confirmed ? "confirmed" : "unverified", { timeout: 12_000 });
    if (confirmed) {
      await expect(evidence.getByRole("link")).toHaveAttribute("href", `https://testnet.bscscan.com/tx/${replacement.hash}`);
      await expect(evidence.getByRole("button", { name: "Check receipt" })).toHaveCount(0);
    } else {
      await expect(evidence.getByRole("link")).toHaveCount(0);
    }
    expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem("writes")!))).toEqual([toFunctionSelector("close()")]);
  });
}

test("Close waits for its receipt across reload and never auto-submits Finalize", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const { close, chain, hash } = await mockRaise(page);
  await close.click();
  const evidence = page.getByRole("region", { name: "Close evidence" });
  await expect(evidence).toContainText("pending");
  await expect(evidence.getByRole("link")).toHaveCount(0);
  await expect(close).toBeDisabled();
  await expect(close).toHaveAccessibleDescription(/pending transaction/);
  await page.locator(".hint-anchor").filter({ has: close }).click();
  await expect(page.getByRole("tooltip")).toContainText("Raise workflow");
  await page.reload();
  await expect(evidence).toContainText("pending");
  await expect(close).toBeDisabled();
  chain.state = 1;
  chain.mined = true;
  await expect(evidence).toContainText("confirmed", { timeout: 15_000 });
  await expect(evidence.getByRole("link")).toHaveAttribute("href", `https://testnet.bscscan.com/tx/${hash}`);
  await expect(page.getByRole("button", { name: "Finalize total" })).toBeEnabled();
  await page.reload();
  await expect(evidence).toContainText("confirmed");
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem("writes")!))).toEqual([toFunctionSelector("close()")]);
});

test("a contract no CipherRaise factory created shows no write controls", async ({ page }) => {
  const { close } = await mockRaise(page, true, true);
  await expect(page.getByRole("heading", { name: "Not a CipherRaise raise" })).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("No CipherRaise launcher factory created this contract.");
  await expect(page.getByRole("button", { name: "Encrypt and contribute", exact: true })).toHaveCount(0);
  await expect(close).toHaveCount(0);
});

test("stale Close refreshes to Finalize without a wallet write", async ({ page }) => {
  const { close, chain } = await mockRaise(page);
  chain.state = 1;
  await close.click();
  await expect(page.getByText(/The raise advanced/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Finalize total" })).toBeEnabled();
  expect(await page.evaluate(() => sessionStorage.getItem("writes"))).toBeNull();
});

test("ambiguous amounts block the button before any transaction", async ({ page }) => {
  await mockRaise(page, true);
  const button = page.getByRole("button", { name: "Encrypt and contribute", exact: true });
  for (const id of ["wrap-amt", "contrib-amt"]) {
    const input = page.locator(`#${id}`);
    await expect(button).toBeEnabled();
    for (const value of ["1,500", "0", "0,0000001"]) {
      await input.fill(value);
      await expect(button).toBeDisabled();
      await expect(button).toHaveAccessibleDescription(/1500.*1\.5/);
    }
    await input.fill("0,02");
    await expect(button).toBeEnabled();
  }
  expect(await page.evaluate(() => sessionStorage.getItem("writes"))).toBeNull();
});

test("the public wrap suggests one amount for the whole raise and says when yours stands out", async ({ page }) => {
  await mockRaise(page, true);
  const steps = page.getByTestId("contribute-steps");
  const amount = page.locator("#wrap-amt");
  await expect(amount).toHaveValue("2");
  await expect(steps).toContainText("Suggested: 2 BNB");
  const reset = steps.getByRole("button", { name: "Use 2 BNB" });
  await expect(reset).toHaveCount(0);
  await amount.fill("1.37");
  await expect(steps).toContainText("can hint at your deposit");
  await expect(amount).toHaveAccessibleDescription(/suggested 2 BNB/);
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await steps.screenshot({ path: test.info().outputPath("wrap.png") });
  await reset.click();
  await expect(amount).toHaveValue("2");
  await expect(amount).toBeFocused();
  await expect(steps).toContainText("Keep what is left encrypted");
});

test("a wallet without test BNB gets some on the page, once", async ({ page }) => {
  const { chain } = await mockRaise(page, true);
  const asked: unknown[] = [];
  let reply: [number, object] = [503, { error: "busy" }];
  let used = false;
  await page.route("**/api/faucet", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { open: true, used } });
    asked.push(route.request().postDataJSON());
    if ("hash" in reply[1]) {
      chain.gas = parseEther("0.002");
      used = true;
    }
    return route.fulfill({ status: reply[0], json: reply[1] });
  });
  const steps = page.getByTestId("contribute-steps");
  const faucet = steps.getByRole("region", { name: "Get test BNB first" });
  await expect(steps).toContainText("This wallet has 0.1 test BNB, enough for the gas.");
  await expect(faucet).toHaveCount(0);
  chain.gas = 0n;
  await expect(faucet).toContainText("This wallet has no test BNB", { timeout: 15_000 });
  const get = faucet.getByRole("button", { name: "Get 0.002 test BNB" });
  await get.click();
  await expect(faucet).toContainText("Not sent");
  reply = [200, { hash: `0x${"b".repeat(64)}` }];
  await get.click();
  await expect(steps).toContainText("This wallet has 0.002 test BNB, enough for the gas.", { timeout: 15_000 });
  await expect(faucet).toHaveCount(0);
  expect(asked).toEqual([{ address: `0x${"1".repeat(40)}` }, { address: `0x${"1".repeat(40)}` }]);

  // The same browser comes back with an empty wallet, and gets no second claim.
  chain.gas = 0n;
  await page.reload();
  await expect(faucet).toContainText("It is once per person", { timeout: 15_000 });
  await expect(faucet.getByRole("button", { name: /^Get/ })).toHaveCount(0);
  await expect(faucet.getByRole("link", { name: "BNB Chain faucet" })).toBeVisible();
});

test("without our faucet the page names the official one and what it asks for", async ({ page }) => {
  const { chain } = await mockRaise(page, true);
  chain.gas = 0n;
  const faucet = page.getByRole("region", { name: "Get test BNB first" });
  await expect(faucet.getByRole("link", { name: "BNB Chain faucet" })).toHaveAttribute("href", "https://www.bnbchain.org/en/testnet-faucet", { timeout: 15_000 });
  await expect(faucet).toContainText("0.002 BNB on BSC Mainnet");
  await expect(faucet.getByRole("button", { name: /^Get/ })).toHaveCount(0);
});

test("one press funds a contribution and skips the deposit the wallet does not need", async ({ page }) => {
  const { chain } = await mockRaise(page, true);
  chain.balance = parseEther("2");
  await page.route((url) => url.hostname !== "127.0.0.1", (route) => route.request().method() === "POST" ? route.fallback() : route.abort());
  const evidence = page.getByRole("region", { name: "Fund evidence" });
  await page.getByRole("button", { name: "Encrypt and contribute", exact: true }).click();
  await expect(evidence.getByText("confirmed")).toHaveCount(2);
  // No relayer answers here, so the run goes no further than the wrap.
  await expect(page.getByRole("list", { name: "Progress" }).locator('[data-state="completed"]')).toHaveCount(1);
  const writes: string[] = await page.evaluate(() => JSON.parse(sessionStorage.getItem("writes")!));
  expect(writes.map(data => data.slice(0, 10))).toEqual([toFunctionSelector("approve(address,uint256)"), toFunctionSelector("wrap(address,uint256)")]);
});

for (const fork of [false, true]) {
  test(`${fork ? "OpenFour" : "Flap"} stops before wallet approval if creation simulation reverts`, async ({ page }) => {
    await installWallet(page, "preflight");
    const target = fork ? OPENFOUR_FACTORY_ADDRESS : PORTAL_ADDRESS;
    let simulated = false;
    const fee = encodeFunctionResult({ abi: PORTAL_ABI, functionName: "SALT_LOCK_FEE", result: 5000000000000000n });
    const read = (data: Hex) => data === toFunctionSelector("SALT_LOCK_FEE()") ? fee : "0x";
    await page.route("**/*", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const { id, method, params } = route.request().postDataJSON();
      const reply = (body: object) => route.fulfill({ json: { id, jsonrpc: "2.0", ...body } });
      if (method !== "eth_call") return reply({ result: "0x61" });
      const { data, to } = params[0];
      if (data.startsWith(toFunctionSelector("aggregate3((address,bool,bytes)[])"))) {
        const batch = decodeFunctionData({ abi: multicall3Abi, data });
        if (batch.functionName !== "aggregate3") throw new Error("Unexpected batch");
        const result = batch.args[0].map(({ callData }) => ({ success: true, returnData: read(callData) }));
        return reply({ result: encodeFunctionResult({ abi: multicall3Abi, functionName: "aggregate3", result }) });
      }
      if (to.toLowerCase() === target.toLowerCase() && params[0].from) {
        const { functionName } = decodeFunctionData({ abi: fork ? OPENFOUR_FACTORY_ABI : PORTAL_ABI, data });
        simulated = functionName === (fork ? "create" : "newLauncher");
        return reply({ error: { code: 3, message: "execution reverted" } });
      }
      return reply({ result: read(data) });
    });
    await page.goto(fork ? "/create?target=fourmeme" : "/create");
    await connect(page).click();
    if (!fork) await page.locator("#create-salt").fill(VERIFIED_E2E_RUN1.salt);
    await page.getByRole("button", { name: fork ? "Deploy on OpenFour fork" : "Deploy via Flap Portal" }).click();
    await expect(page.getByRole("status").filter({ hasText: /contract rejected/ }).first()).toBeVisible();
    expect(simulated).toBe(true);
    await expect(page.locator("body")).not.toHaveAttribute("data-wallet-write");
  });
}

test("mobile without an extension offers setup, recheck and keyboard dismissal", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/visible");
  await connect(page).click();
  await expect(dialog(page)).toContainText("No wallet detected");
  await expect(dialog(page).getByRole("link", { name: "Install MetaMask" })).toHaveAttribute("href", "https://metamask.io/download/");
  await dialog(page).getByText("Check again").click();
  await expect(dialog(page)).toContainText("No wallet detected");
  expect(await dialog(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(connect(page)).toBeFocused();
});

test("mobile Connect stays labeled and detects late injection without requesting access", async ({ page }, testInfo) => {
  await installWallet(page, "late");
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 337, 345, 360, 361, 375, 385, 390, 401, 430]) {
    await page.setViewportSize({ width, height: 740 });
    await expect(connect(page).locator("span").first()).toBeVisible();
    await expect(async () => {
      const bar = await page.locator(".nav-inner").boundingBox();
      expect(bar!.height, `Header at ${width}px`).toBeLessThan(76);
    }).toPass({ timeout: 2000 });
    if (width === 390) await page.screenshot({ path: testInfo.outputPath("connect-home.png"), animations: "disabled" });
  }
  await page.setViewportSize({ width: 320, height: 568 });
  await connect(page).click();
  await expect(dialog(page)).toContainText("No wallet detected");
  await page.evaluate(() => window.dispatchEvent(new Event("test:inject")));
  await dialog(page).getByRole("button", { name: "Browser wallet" }).click();
  const wallet = page.getByRole("button", { name: /^Wallet 0x1111/ });
  await expect(wallet).toHaveText(/1111$/);
  expect((await page.locator(".nav-inner").boundingBox())!.height).toBeLessThan(76);
  await wallet.click();
  const disconnect = page.getByRole("button", { name: "Disconnect" });
  await expect(disconnect).toBeInViewport({ ratio: 1 });
  await disconnect.click();
  await expect(connect(page)).toBeVisible();
});

test("embedded HTTPS preview offers a new tab and a mobile link to the current route", async ({ page, request }, testInfo) => {
  const origin = "https://preview.example";
  await page.route(`${origin}/**`, async (route) => {
    const url = new URL(route.request().url());
    await route.fulfill({ response: await request.get(url.pathname) });
  });
  await page.route("https://host.example/", (route) => route.fulfill({
    contentType: "text/html",
    body: `<iframe src="${origin}/visible" width="390" height="844"></iframe>`,
  }));
  await page.goto("https://host.example/");
  const frame = page.frameLocator("iframe");
  await frame.getByRole("button", { name: "Connect testnet" }).click();
  await expect(frame.getByRole("link", { name: "Open in a new tab" })).toHaveAttribute("href", `${origin}/visible`);
  await expect(frame.getByRole("link", { name: "Open in MetaMask Mobile" })).toHaveAttribute("href", "https://link.metamask.io/dapp/preview.example/visible");
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: async (text: string) => { document.body.dataset.copied = text; },
    } });
  });
  await page.goto(`${origin}/create?target=fourmeme&extra=ignored`);
  await connect(page).click();
  await expect(dialog(page).getByRole("link", { name: "Open in MetaMask Mobile" }))
    .toHaveAttribute("href", "https://link.metamask.io/dapp/preview.example/create?target=fourmeme");
  await expect(dialog(page)).toBeInViewport({ ratio: 1 });
  await expect(dialog(page).getByRole("button", { name: "Check again" })).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("connect-320.png"), animations: "disabled" });
  await dialog(page).getByRole("button", { name: "Copy link for another wallet" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-copied", `${origin}/create?target=fourmeme`);
  for (const run of [4, 7, 8, 10, 13, 22]) {
    await page.goto(`${origin}/proof?run=${run}`);
    await connect(page).click();
    await expect(dialog(page).getByRole("link", { name: "Open in MetaMask Mobile" }))
      .toHaveAttribute("href", `https://link.metamask.io/dapp/preview.example/proof?run=${run}`);
  }
  await page.goto(`${origin}/proof?run=23&step=dividends&extra=ignored#skip`);
  await connect(page).click();
  await expect(dialog(page).getByRole("link", { name: "Open in MetaMask Mobile" }))
    .toHaveAttribute("href", "https://link.metamask.io/dapp/preview.example/proof?run=23&step=dividends");
  await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error("Denied"); }; });
  await dialog(page).getByRole("button", { name: "Copy link for another wallet" }).click();
  await expect(dialog(page).getByRole("textbox")).toHaveValue(`${origin}/proof?run=23&step=dividends`);
});

test("a single extension can reject, retry, switch to 97 and disconnect", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await installWallet(page, "retry");
  await page.goto("/visible");
  await connect(page).click();
  await expect(dialog(page).getByRole("alert")).toContainText("cancelled");
  await dialog(page).getByText("Try again").click();
  await page.getByRole("button", { name: /^Wallet 0x1111/ }).click();
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(connect(page)).toBeVisible();
});

test("each wallet asset keeps its own amount", async ({ page }) => {
  await page.goto("/wallet");
  const assets = page.getByRole("group", { name: "Confidential asset" });
  const amount = page.locator("#wallet-amount");
  await amount.fill("250");
  await assets.getByRole("button", { name: /cWBNB/ }).click();
  await expect(amount).toHaveValue("0.01");
  await amount.fill("2,000");
  await expect(amount).toHaveAttribute("aria-invalid", "true");
  await amount.fill("02");
  await amount.press("Home");
  await amount.press("ArrowRight");
  await amount.pressSequentially(",0");
  await expect(amount).toHaveValue("0,02");
  await expect(amount).toHaveAttribute("aria-invalid", "false");
  await assets.getByRole("button", { name: /Custom/ }).click();
  await expect(amount).toHaveValue("");
  await assets.getByRole("button", { name: /cUSD/ }).click();
  await expect(amount).toHaveValue("250");
  await assets.getByRole("button", { name: /cWBNB/ }).click();
  await expect(amount).toHaveValue("0,02");
});

test("both mobile creation forms offer wallet connection before deployment", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 750 });
  for (const path of ["/create", "/create?target=fourmeme"]) {
    await page.goto(path);
    const connectWallet = page.getByRole("main").getByRole("button", { name: "Connect testnet wallet" });
    await expect(connectWallet).toBeInViewport({ ratio: 1 });
    await connectWallet.click();
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press("Escape");
  }
});

test("the inline prompt lists distinct wallets and connects the selected provider", async ({ page }) => {
  await installWallet(page, "multiple");
  await page.goto("/wallet");
  await page.getByRole("button", { name: "Connect testnet wallet" }).first().click();
  await expect(dialog(page).getByRole("button", { name: /^Wallet / })).toHaveCount(2);
  await expect(dialog(page).getByText("Browser wallet")).toHaveCount(0);
  await dialog(page).getByText("Wallet 1").click();
  await expect(page.getByRole("button", { name: /^Wallet 0x2222/ })).toBeVisible();
});

test("a failed network change exposes a retry rather than claiming testnet is active", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await installWallet(page, "wrong-chain");
  await page.goto("/visible");
  await connect(page).click();
  await expect(page.getByText(/Wrong network\./)).toBeVisible();
  await expect(page.getByRole("button", { name: "Switch to BSC Testnet" }).locator("span").first()).toBeVisible();
  await page.getByRole("button", { name: "Switch to BSC Testnet" }).click();
  await expect(page.getByRole("button", { name: /^Wallet 0x1111/ })).toBeVisible();
});
