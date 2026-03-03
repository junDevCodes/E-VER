import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Backend URL — override via VITE_BACKEND_URL for remote backend (e.g. 4050 laptop)
// Default: localhost for same-machine dev
const backendUrl = process.env.VITE_BACKEND_URL ?? "http://localhost:8000";
const backendWsUrl = backendUrl.replace(/^http/, "ws");

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/ws": {
        target: backendWsUrl,
        ws: true,
      },
      "/api": {
        target: backendUrl,
        changeOrigin: true,
      },
    },
  },
});
