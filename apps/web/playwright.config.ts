import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

// Use the macOS Chrome the project was first verified on when it exists. Set
// PLAYWRIGHT_CHROME_PATH to use another binary. With neither, Playwright's own Chromium runs.
const MAC_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const executablePath = process.env.PLAYWRIGHT_CHROME_PATH || (existsSync(MAC_CHROME) ? MAC_CHROME : undefined);

export default defineConfig({
  testDir: "./e2e",
  timeout: 45_000,
  retries: 0,
  use: {
    baseURL: `http://127.0.0.1:${process.env.PLAYWRIGHT_PREVIEW_PORT || 4173}`,
    headless: true,
    launchOptions: {
      ...(executablePath ? { executablePath } : {}),
      args: ["--use-gl=angle", "--use-angle=swiftshader"],
    },
  },
});
