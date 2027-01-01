import { expect, test, type Page } from "@playwright/test";
import { decodeFunctionData, parseAbi, parseTransaction, zeroAddress, zeroHash, type Hex } from "viem";
import { flapDemo } from "../src/lib/flap-demo.ts";

const panel = (page: Page) => page.getByTestId("flap-page");

/** Reads come from BSC Testnet. Transactions stop here, so nothing is ever sent. */
async function holdTransactions(page: Page) {
  const sent: Hex[] = [];
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.method() !== "POST") return route.fallback();
    let body: unknown;
    try { body = request.postDataJSON(); } catch { return route.fallback(); }
    const calls = [body].flat() as { id: number; method?: string; params: Hex[] }[];
    const own = (method?: string) => method === "eth_sendRawTransaction" || method === "eth_getTransactionReceipt";
    if (!calls.some(({ method }) => own(method))) return route.fallback();
    expect(calls.every(({ method }) => own(method))).toBe(true);
    const replies = calls.map(({ id, method, params }) => {
      const hash = `0x${"a".repeat(64)}`;
      if (method === "eth_sendRawTransaction") { sent.push(params[0]); return { jsonrpc: "2.0", id, result: hash }; }
      return { jsonrpc: "2.0", id, result: {
        transactionHash: hash, blockHash: zeroHash, blockNumber: "0x4", transactionIndex: "0x0", status: "0x1", type: "0x0", from: zeroAddress, to: flapDemo.taxVault,
        contractAddress: null, cumulativeGasUsed: "0x1", gasUsed: "0x1", effectiveGasPrice: "0x1", logsBloom: `0x${"0".repeat(512)}`, logs: [],
      } };
    });
    return route.fulfill({ json: Array.isArray(body) ? replies : replies[0] });
  });
  return sent;
}

test("the dividend panel shows the token's real public total with Flap's own components", async ({ page }) => {
  await page.goto("/flap/dividends");
  const flap = panel(page);
  await expect(flap.getByRole("button", { name: "Connect wallet" })).toBeEnabled({ timeout: 45_000 });
  await expect(flap).toContainText(/Tax shared so far\s*[\d,.]+ test USD/i);
  await expect(flap).toContainText("Only wallets that joined the raise have a share");
  // A button that cannot work yet is not shown. The one that is there leads to it.
  await expect(flap.getByRole("button", { name: "Claim dividends" })).toHaveCount(0);
  await expect(flap).toContainText("Connect the wallet you used in the raise");
  // Flap's own button: lime, with its cut corners.
  const button = flap.locator("[data-flap-ui=button]");
  await expect(button).toHaveCSS("text-transform", "uppercase");
  expect(await button.evaluate((el) => getComputedStyle(el, "::before").backgroundColor)).toBe("rgb(208, 255, 0)");
  // Flap has given this vault no risk status, and the panel must not hide that.
  await expect(flap).toContainText("Flap has not provided a contract risk status");
});

test("a claim from the panel sends the vault's own claim with a safe gas limit", async ({ page }) => {
  const sent = await holdTransactions(page);
  await page.goto("/flap/dividends");
  await panel(page).getByRole("button", { name: "Connect wallet" }).click({ timeout: 45_000 });
  await page.getByRole("dialog", { name: "Connect wallet" }).getByRole("button", { name: "Use a temporary wallet" }).click();
  const claim = panel(page).getByRole("button", { name: "Claim dividends" });
  await expect(claim).toBeEnabled({ timeout: 45_000 });
  await claim.click();
  // This wallet never joined, so the vault keeps no record of it and the panel must say so.
  await expect(panel(page)).toContainText("the vault has no dividend record for this wallet", { timeout: 45_000 });
  expect(sent).toHaveLength(1);
  const { to, value, data, gas } = parseTransaction(sent[0]);
  expect([to!.toLowerCase(), value ?? 0n, gas]).toEqual([flapDemo.taxVault.toLowerCase(), 0n, 3_000_000n]);
  expect(decodeFunctionData({ abi: parseAbi(["function claim()"]), data: data! }).functionName).toBe("claim");
});

test("the launched raise leads to its dividends, and the dividends back to the raise", async ({ page }) => {
  await page.goto(`/flap/${flapDemo.launcher}`);
  await page.getByRole("link", { name: "See its dividends" }).click({ timeout: 45_000 });
  await expect(page).toHaveURL(/\/flap\/dividends$/);
  await expect(page.getByRole("link", { name: "See this raise" })).toHaveAttribute("href", `/raise/${flapDemo.launcher}`);
});

test("on a phone the page starts within the first screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/flap/${flapDemo.launcher}`);
  await expect(panel(page).getByRole("heading", { name: "Launched" })).toBeInViewport({ ratio: 1, timeout: 45_000 });
});

test("the link to the amount stays on our site, without Flap's warning about leaving Flap", async ({ page }) => {
  await page.goto("/flap/dividends");
  await panel(page).getByRole("link", { name: "See your amount on CipherRaise" }).click({ timeout: 45_000 });
  await expect(page).toHaveURL(new RegExp(`/raise/${flapDemo.launcher}$`, "i"));
});

test("the panel speaks the languages it has and fits every width", async ({ page }, info) => {
  await page.goto("/flap/dividends");
  await expect(panel(page)).toContainText("Encrypted dividends", { timeout: 45_000 });
  const languages = page.getByRole("combobox", { name: "Language" });
  await expect(languages.getByRole("option")).toHaveText(["English", "中文"]);
  for (const [language, title] of [["zh", "加密分红"], ["en", "Encrypted dividends"]] as const) {
    await languages.selectOption(language);
    await expect(panel(page)).toContainText(title);
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${language} at ${width}`).toBeLessThanOrEqual(width);
      if (width === 390 || width === 1440) await page.screenshot({ path: info.outputPath(`${language}-${width}.png`), fullPage: true, animations: "disabled" });
    }
  }
});

test("Flap's styles stay inside the panel", async ({ page }) => {
  const look = () => page.evaluate(() => [...document.querySelectorAll("header *, footer *, h1, .lead, .container, .btn")].map((el) => {
    const style = getComputedStyle(el);
    return [el.tagName, el.className.toString(), ...["display", "color", "font-size", "line-height", "padding", "margin", "border", "background-color", "text-transform", "max-width"].map((name) => style.getPropertyValue(name))].join("|");
  }));
  await page.goto("/flap");
  await expect(panel(page)).toContainText("Create a raise");
  const before = await look();
  await page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "Dividends" }).click();
  await expect(panel(page)).toContainText("Encrypted dividends", { timeout: 45_000 });
  await page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "Create a raise" }).click();
  await expect(panel(page)).toContainText("Create a raise");
  await page.mouse.move(0, 0);
  await expect.poll(look).toEqual(before);
});
