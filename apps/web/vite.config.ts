import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "tailwindcss";
import { fileURLToPath } from "node:url";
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
  resolve: {
    // Our pages for Flap live in /flap-ui and import by the names Flap's template uses.
    alias: {
      "@/src/sdk": "@flapsdk/vault-runtime/sdk",
      "@/src/ui": fileURLToPath(new URL("./src/lib/flap-ui.tsx", import.meta.url)),
    },
    dedupe: ["@flapsdk/vault-runtime", "lucide-react", "viem"],
  },
  css: {
    // Only src/styles/flap-kit.css asks Tailwind for anything.
    postcss: { plugins: [tailwindcss({ config: fileURLToPath(new URL("./tailwind.flap.config.js", import.meta.url)) })] },
  },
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
