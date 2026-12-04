import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Flask's app.run() listens on port 5000. Vite forwards /api there in development.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": "http://127.0.0.1:5000",
    },
  },
});
