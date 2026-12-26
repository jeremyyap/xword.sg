import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

// Cryptic SG (cryptic.jeremyy.dev): its own site, built into dist-cryptic/.
// Its pages are in cryptic/ and its code in src/cryptic/, which shares a few modules with Xword SG.
export default defineConfig({
  root: resolve(import.meta.dirname, "cryptic"),
  publicDir: resolve(import.meta.dirname, "public-cryptic"),
  plugins: [react()],
  build: {
    outDir: resolve(import.meta.dirname, "dist-cryptic"),
    emptyOutDir: true,
    rollupOptions: {
      // The player, and the editor at /editor/ (its own entry, so its code
      // never loads for players).
      input: {
        main: resolve(import.meta.dirname, "cryptic/index.html"),
        editor: resolve(import.meta.dirname, "cryptic/editor/index.html"),
      },
    },
  },
  server: {
    port: 5174,
    // src/ and node_modules/ are outside the root.
    fs: { allow: [import.meta.dirname] },
    proxy: {
      "/api": { target: "https://cryptic.jeremyy.dev", changeOrigin: true },
    },
  },
});
