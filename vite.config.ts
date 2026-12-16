import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      // The player, and the builder at /builder/ (its own entry, so
      // its code never loads for players).
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        builder: resolve(import.meta.dirname, "builder/index.html"),
      },
    },
  },
  server: {
    // The saves API is same-origin in production (CloudFront /api/*), so
    // send it to the live site during development.
    proxy: {
      "/api": { target: "https://xword.jeremyy.dev", changeOrigin: true },
    },
  },
});
