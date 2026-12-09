import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Flask's app.run() listens on port 5000. Vite forwards /api there in development.
export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:5000",
        changeOrigin: false,
        configure(proxy) {
          proxy.on("proxyReq", (proxyReq, req) => {
            if (req.headers.host) proxyReq.setHeader("X-Forwarded-Host", req.headers.host);
            proxyReq.setHeader("X-Forwarded-Proto", "http");
          });
        },
      },
    },
  },
});
