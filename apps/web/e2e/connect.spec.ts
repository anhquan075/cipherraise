import { expect, test, type Page } from "@playwright/test";
import { decodeFunctionData, encodeFunctionResult, multicall3Abi, toFunctionSelector, type Hex } from "viem";
import { PORTAL_ABI, PORTAL_ADDRESS, VERIFIED_E2E_RUN1 } from "../src/lib/contracts";
import { OPENFOUR_FACTORY_ABI, OPENFOUR_FACTORY_ADDRESS } from "../src/lib/openfour";

const connect = (page: Page) => page.getByRole("button", { name: "Connect testnet", exact: true });
const dialog = (page: Page) => page.getByRole("dialog", { name: "Connect wallet" });

function installWallet(page: Page, mode: "retry" | "multiple" | "wrong-chain" | "preflight") {
  return page.addInitScript((mode) => {
    function provider(digit: string) {
      let rejected = false;
      let chain = "0x1";
      let connected = false;
      const accounts = [`0x${digit.repeat(40)}`];
      return {
        on() {},
        removeListener() {},
        async request({ method, params }: { method: string; params?: { chainId: string }[] }) {
          if (method === "eth_sendTransaction") {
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

test("embedded HTTPS preview offers a new tab and a mobile link to the current route", async ({ page, request }) => {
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
  await page.goto(`${origin}/create?target=fourmeme&extra=ignored`);
  await connect(page).click();
  await expect(dialog(page).getByRole("link", { name: "Open in MetaMask Mobile" }))
    .toHaveAttribute("href", "https://link.metamask.io/dapp/preview.example/create?target=fourmeme");
});

test("a single extension can reject, retry, switch to 97 and disconnect", async ({ page }) => {
  await installWallet(page, "retry");
  await page.goto("/visible");
  await connect(page).click();
  await expect(dialog(page).getByRole("alert")).toContainText("cancelled");
  await dialog(page).getByText("Try again").click();
  await page.getByRole("button", { name: /Disconnect wallet 0x1111/ }).click();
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
  await expect(page.getByRole("button", { name: /Disconnect wallet 0x2222/ })).toBeVisible();
});

test("a failed network change exposes a retry rather than claiming testnet is active", async ({ page }) => {
  await installWallet(page, "wrong-chain");
  await page.goto("/visible");
  await connect(page).click();
  await expect(page.getByText(/Wrong network\./)).toBeVisible();
  await page.getByRole("button", { name: "Switch to BSC Testnet" }).click();
  await expect(page.getByRole("button", { name: /Disconnect wallet 0x1111/ })).toBeVisible();
});
