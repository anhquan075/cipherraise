import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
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
          motion: ["gsap", "lenis", "motion"],
          web3: ["viem", "wagmi", "@tanstack/react-query"],
        },
      },
    },
  },
});
