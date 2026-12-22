import auditedRun from "../src/data/flap-run-15.json" with { type: "json" };
import { expect, test, type Page } from "@playwright/test";
import {
  decodeFunctionData,
  decodeFunctionResult,
  encodeAbiParameters,
  encodeFunctionResult,
  parseAbi,
  toFunctionSelector,
  type Hex,
} from "viem";

// A verified launched raise on BSC Testnet. Its real data is read as usual; only the reads below are
// rewritten in flight, so the page can be shown a raise with any crowd size, state or auditor without a transaction.
const LAUNCHER = "0xA379fB1eD945acd2859D83678e77009dC05D7bFa";
const FAKE_AUDITOR = "0x00000000000000000000000000000000000a0d17";

const abi = parseAbi([
  "function contributorCount() view returns (uint64)",
  "function state() view returns (uint8)",
  "function auditor() view returns (address)",
  "function saleDeadline() view returns (uint64)",
]);
const SELECTOR = {
  contributorCount: toFunctionSelector(abi[0]),
  state: toFunctionSelector(abi[1]),
  auditor: toFunctionSelector(abi[2]),
  saleDeadline: toFunctionSelector(abi[3]),
};

interface RpcCall {
  id: number;
  method: string;
  params?: [{ to?: string; data?: string }];
}

interface Overrides {
  contributorCount?: number;
  state?: number;
  auditor?: string;
}

// wagmi batches reads through Multicall3, so the launcher's calls arrive inside one `aggregate3` call.
const multicallAbi = parseAbi([
  "function aggregate3((address target, bool allowFailure, bytes callData)[] calls) payable returns ((bool success, bytes returnData)[] returnData)",
]);

/** The answer to override for one launcher call, or undefined to leave it alone. */
function overrideFor(callData: Hex, overrides: Overrides): Hex | undefined {
  // An open contract with the recorded (past) deadline is ready to close, not accept contributions.
  if (overrides.state === 0 && callData.startsWith(SELECTOR.saleDeadline)) {
    return encodeAbiParameters([{ type: "uint64" }], [BigInt(Math.floor(Date.now() / 1000) + 3600)]);
  }
  if (callData.startsWith(SELECTOR.contributorCount) && overrides.contributorCount !== undefined) {
    return encodeAbiParameters([{ type: "uint64" }], [BigInt(overrides.contributorCount)]);
  }
  if (callData.startsWith(SELECTOR.state) && overrides.state !== undefined) {
    return encodeAbiParameters([{ type: "uint8" }], [overrides.state]);
  }
  if (callData.startsWith(SELECTOR.auditor) && overrides.auditor !== undefined) {
    return encodeAbiParameters([{ type: "address" }], [overrides.auditor as `0x${string}`]);
  }
  return undefined;
}

/**
 * Rewrites the launcher's crowd, state, deadline and auditor answers, whether they are sent alone or
 * inside a Multicall3 batch. Any call that does not target the launcher passes through untouched, whichever RPC
 * host the app was built with.
 */
async function showRaiseAs(page: Page, overrides: Overrides) {
  const launcherHex = LAUNCHER.slice(2).toLowerCase();
  await page.route("**/*", async (route) => {
    const request = route.request();
    const raw = request.method() === "POST" ? request.postData() : null;
    if (!raw || !raw.includes('"jsonrpc"') || !raw.toLowerCase().includes(launcherHex)) return route.fallback();

    const response = await route.fetch();
    const body = await response.json();
    const parsed = JSON.parse(raw) as RpcCall | RpcCall[];
    const calls = Array.isArray(parsed) ? parsed : [parsed];
    const replies: { id: number; result: Hex }[] = Array.isArray(body) ? body : [body];

    for (const call of calls) {
      const { to, data } = call.params?.[0] ?? {};
      const reply = replies.find((r) => r.id === call.id);
      if (call.method !== "eth_call" || !reply || !data) continue;

      if (data.startsWith(toFunctionSelector(multicallAbi[0]))) {
        const { args } = decodeFunctionData({ abi: multicallAbi, data: data as Hex });
        const results = [...decodeFunctionResult({ abi: multicallAbi, functionName: "aggregate3", data: reply.result })];
        args[0].forEach((sub, i) => {
          if (sub.target.toLowerCase() !== LAUNCHER.toLowerCase()) return;
          const replacement = overrideFor(sub.callData, overrides);
          if (replacement) results[i] = { success: true, returnData: replacement };
        });
        reply.result = encodeFunctionResult({ abi: multicallAbi, functionName: "aggregate3", result: results });
      } else if (to?.toLowerCase() === LAUNCHER.toLowerCase()) {
        const replacement = overrideFor(data as Hex, overrides);
        if (replacement) reply.result = replacement;
      }
    }
    await route.fulfill({ response, json: body });
  });
}

test.describe("privacy floor meter and auditor view", () => {
  // The auditor page keeps scanning logs in the background; drop the routes so none is mid-flight when a test ends.
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  for (const { wallets, level, headline, inference } of [
    { wallets: 1, level: "exposed", headline: "One wallet has tried.", inference: /is its amount/ },
    { wallets: 2, level: "thin", headline: "2 wallets have tried.", inference: /subtract/ },
    { wallets: 10, level: "wider", headline: "10 wallets have tried.", inference: /refused attempts/ },
  ]) {
    test(`reads ${wallets} wallet${wallets === 1 ? "" : "s"} as ${level}`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));
      await showRaiseAs(page, { contributorCount: wallets });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/raise/${LAUNCHER}`);

      const meter = page.getByTestId("privacy-floor");
      await expect(meter).toBeVisible({ timeout: 20_000 });
      await expect(meter).toHaveAttribute("data-level", level);
      await expect(page.getByTestId("privacy-floor-headline")).toHaveText(headline);
      await expect(page.getByTestId("privacy-floor-inference")).toContainText(inference);

      // The count is labelled as wallets that tried, never as contributors, and the page never claims anonymity.
      await expect(page.getByTestId("raise-status")).toContainText("Wallets that tried");
      await expect(page.getByTestId("raise-status")).not.toContainText("Contributing wallets");
      await expect(meter).toContainText("Wallet addresses are public");
      await expect(meter).toContainText("Transfer event");
      await expect(meter).not.toContainText(/anonymous/i);

      expect(errors).toEqual([]);
    });
  }

  test("an open raise says the total is published when it closes", async ({ page }) => {
    await showRaiseAs(page, { contributorCount: 3, state: 0 });
    await page.goto(`/raise/${LAUNCHER}`);
    await expect(page.getByTestId("privacy-floor-inference")).toContainText("published when the raise closes", {
      timeout: 20_000,
    });
  });

  test("a raise with no auditor still explains public amounts and inference", async ({ page }) => {
    await showRaiseAs(page, { state: 0 });
    await page.goto(`/raise/${LAUNCHER}`);
    const note = page.getByTestId("auditor-note");
    await expect(note).toBeVisible({ timeout: 20_000 });
    await expect(note).toContainText("No auditor was named");
    await expect(note).toContainText("wrap and unwrap amounts");
    await expect(note).toContainText("subtract their own deposits");
    await expect(note).toContainText("creator has no special access");
    await expect(page.getByTestId("raise-details")).toContainText("None");
  });

  test("a named auditor is shown before contributing, with what it can and cannot read", async ({ page }) => {
    await showRaiseAs(page, { state: 0, auditor: FAKE_AUDITOR });
    await page.goto(`/raise/${LAUNCHER}`);
    const note = page.getByTestId("auditor-note");
    await expect(note).toBeVisible({ timeout: 20_000 });
    await expect(note).toContainText(FAKE_AUDITOR, { ignoreCase: true });
    await expect(note).toContainText("decrypt every wallet’s credit and refund");
    await expect(note).toContainText("One person can control several wallets");
    await expect(note).toContainText("can calculate both from your contribution and public figures");
    await note.getByRole("link", { name: "Open the auditor view" }).click();
    await expect(page).toHaveURL(new RegExp(`/auditor/${LAUNCHER}$`));
  });

  test("the auditor view states its scope and the limit of the wallet list, and asks for the auditor wallet", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await showRaiseAs(page, { auditor: FAKE_AUDITOR });
    await page.goto(`/auditor/${LAUNCHER}`);

    await expect(page.getByTestId("auditor-scope")).toContainText("Reads credited contributions, not outside balances");
    await expect(page.getByTestId("auditor-scope")).toContainText("can infer shares and dividends");
    await expect(page.getByTestId("auditor-named")).toContainText(FAKE_AUDITOR, { ignoreCase: true, timeout: 20_000 });
    // Decryption stays off without the named auditor's wallet.
    await expect(page.getByRole("button", { name: /Decrypt all amounts/ })).toBeDisabled();
    // The public node keeps only recent blocks, and the page says its wallet list can be incomplete.
    await expect(page.getByTestId("auditor-wallets")).toContainText("Earlier wallets may be missing", { timeout: 60_000 });
    expect(errors).toEqual([]);
  });

  test("the role preview separates decryption from inference without a wallet", async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const path of ["/visible", "/auditor"]) {
      await page.goto(path);
      const preview = page.getByRole("region", { name: "Example Flap permissions" });
      const selected = preview.getByRole("button", { pressed: true });
      await expect(selected).toHaveText(path === "/visible" ? "Public" : "Auditor");
      for (const width of [320, 390, 1440]) {
        await page.setViewportSize({ width, height: 920 });
        for (const [name, values] of [
          ["Public", ["Locked", "Locked", "Locked"]],
          ["Holder", ["Own wallet", "Own wallet", "Own wallet"]],
          ["Auditor", ["All wallets", "Can infer", "Can infer"]],
        ] as const) {
          const button = preview.getByRole("button", { name });
          await button.press("Space");
          await expect(button).toBeFocused();
          await expect(preview.locator("dd")).toHaveText([...values]);
          await expect(preview).toContainText("Wrap and unwrap amounts");
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        }
        if (path === "/auditor") await preview.screenshot({ path: testInfo.outputPath(`access-${width}.png`), animations: "disabled" });
      }
    }
  });

  test("the auditor route without an address asks for one", async ({ page }) => {
    await page.goto("/auditor");
    const picker = page.getByTestId("auditor-picker");
    await expect(picker).toBeVisible();
    await expect(picker.getByRole("button", { name: "Open auditor view" })).toBeDisabled();
    await picker.getByLabel("Launcher address").fill(LAUNCHER);
    await picker.getByRole("button", { name: "Open auditor view" }).click();
    await expect(page).toHaveURL(new RegExp(`/auditor/${LAUNCHER}$`));
  });

  test("the auditor page shows a real audited raise and leads to its receipts", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/auditor");
    const example = page.getByTestId("audited-example");
    await expect(example.getByRole("listitem")).toHaveCount(3);
    await expect(example.getByText("Auditor read it")).toHaveCount(3);
    await expect(example.getByRole("button", { name: "About this example" })).toHaveAccessibleDescription(/scripted.*receipt cannot prove/);
    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width}px`).toBe(0);
    }
    await expect(example.getByRole("link", { name: "Open the raise" })).toHaveAttribute("href", `/raise/${auditedRun.launcher}`);
    await example.getByRole("link", { name: "See receipts" }).click();
    const row = page.locator("#proof-auditor-read");
    await expect(row.getByRole("button")).toHaveAttribute("aria-expanded", "true");
    await expect(row).toBeInViewport();
    await expect(row.locator('a[href*="/tx/0x"]')).toHaveCount(4);
  });

  test("the example opens in the auditor view with its auditor and wallets, all encrypted", async ({ page }) => {
    await page.goto("/auditor");
    await page.getByRole("link", { name: "Check Run 15 without a wallet" }).click();
    await expect(page.getByTestId("auditor-named")).toContainText(auditedRun.auditor, { timeout: 60_000 });
    for (const wallet of auditedRun.wallets) {
      await expect(page.getByTestId("auditor-wallets").getByRole("row").filter({ hasText: wallet })).toContainText("Encrypted", { timeout: 60_000 });
    }
  });
});
