import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // The saves API is same-origin in production (CloudFront /api/*), so
    // send it to the live site during development.
    proxy: {
      "/api": { target: "https://xword.jeremyy.dev", changeOrigin: true },
    },
  },
});
