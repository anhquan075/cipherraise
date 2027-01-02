import { expect, type Page } from "@playwright/test";
import { answer, open, refuses, type Chain } from "./chain";

const WIDTHS = [320, 390, 768, 1440];

/** Answers every read of the chain from `chain`. Nothing reaches a network, and no wallet request is sent. */
export async function visit(page: Page, path: string, chain: Partial<Chain> = {}) {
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

export async function connect(page: Page) {
  await page.getByRole("button", { name: "Connect testnet", exact: true }).click();
  await page.getByRole("dialog", { name: "Connect wallet" }).getByRole("button", { name: "Use a temporary wallet" }).click();
  await expect(page.getByRole("button", { name: /^Wallet 0x/ })).toBeVisible();
}

export async function fits(page: Page) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `no sideways scroll at ${width}px`).toBeLessThanOrEqual(width);
  }
}

/** Kept as pictures of the run, at the size of a desktop and a phone. */
export async function picture(page: Page, name: string, path: (file: string) => string) {
  for (const [size, width] of [["desktop", 1440], ["phone", 390]] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path(`${name}-${size}.png`), fullPage: true, animations: "disabled" });
  }
}
