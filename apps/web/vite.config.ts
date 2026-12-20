import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
const api = "http://127.0.0.1:" + (process.env.PORT || 4100);
export default defineConfig({
  // Keep the running dev server's optimized modules outside npm's install tree.
  cacheDir: fileURLToPath(new URL("../../.data/vite/web", import.meta.url)),
  plugins: [react(), tailwind()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/lightweight-charts"))
            return "candlesticks";
          if (id.includes("/node_modules/recharts/")) return "performance";
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id))
            return "react";
          if (id.includes("node_modules/zod/")) return "validation";
        },
      },
    },
  },
  server: {
    host: "localhost",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": api,
      "/socket.io": { target: api, ws: true },
    },
  },
});
