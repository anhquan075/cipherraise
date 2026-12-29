import { defineConfig } from "@playwright/test";
import base from "./playwright.config.ts";
import { FACTORY } from "./e2e-price/chain.ts";

const port = 4174;
const site = "node_modules/.cache/price-site";

/**
 * The screens of a raise with hidden price limits. Nothing is deployed, so the site hides them. This run builds a copy that
 * names a made-up factory, and every read of the chain is answered by `e2e-price/chain.ts`.
 */
export default defineConfig({
  ...base,
  testDir: "./e2e-price",
  webServer: {
    command: `pnpm exec vite build --outDir ${site} --emptyOutDir && pnpm exec vite preview --outDir ${site} --host 127.0.0.1 --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}`,
    env: { VITE_PRICE_FACTORY: FACTORY },
    timeout: 180_000,
    reuseExistingServer: false,
  },
  use: { ...base.use, baseURL: `http://127.0.0.1:${port}` },
});
