import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

// The live suite spends testnet gas, so it has its own config and is never part of `playwright test`.
// PRIVATE_KEY (a funded BSC Testnet key) pays for the throwaway wallets. PLAYWRIGHT_CHROME_PATH picks the browser.
const MAC_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const executablePath = process.env.PLAYWRIGHT_CHROME_PATH || (existsSync(MAC_CHROME) ? MAC_CHROME : undefined);
// Chromium does not read HTTPS_PROXY by itself; pass the same proxy when the environment has one.
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "127.0.0.1,localhost" } : undefined;

export default defineConfig({
  testDir: "./e2e-live",
  timeout: 75 * 60_000,
  retries: 0,
  workers: 1,
  use: {
    // LIVE_SITE=https://... runs against a deployed site instead of the local build.
    baseURL: process.env.LIVE_SITE ?? "http://127.0.0.1:4173",
    actionTimeout: 120_000,
    headless: true,
    launchOptions: {
      ...(executablePath ? { executablePath } : {}),
      ...(proxy ? { proxy } : {}),
      args: ["--use-gl=angle", "--use-angle=swiftshader"],
    },
  },
  webServer: { command: "pnpm preview", url: "http://127.0.0.1:4173", reuseExistingServer: true, timeout: 60_000 },
});
