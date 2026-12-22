import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { OPEN_RAISE_PAGE, openRaiseHtml } from "./src/lib/raise-preview.ts";

export default defineConfig({
  plugins: [
    react(),
    {
      name: "open-raise-page",
      apply: "build",
      enforce: "post",
      generateBundle: {
        order: "post",
        handler(_options, bundle) {
          const shared = bundle["index.html"];
          if (shared?.type !== "asset") this.error("index.html was not built");
          this.emitFile({ type: "asset", fileName: OPEN_RAISE_PAGE, source: openRaiseHtml(String(shared.source)) });
        },
      },
    },
  ],
  worker: {
    format: "es",
  },
  optimizeDeps: {
    exclude: ["@zama-fhe/sdk", "@fhevm/sdk"],
  },
  build: {
    target: "es2022",
    rollupOptions: {
      output: {
        manualChunks: {
          three: ["three"],
          icons: ["lucide-react"],
        },
      },
    },
  },
});
