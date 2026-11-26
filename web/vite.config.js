import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  server: { fs: { allow: [".."] } }, // the eval page reads ../eval/notes.json
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      input: { main: resolve(__dirname, "index.html"), eval: resolve(__dirname, "eval.html") },
    },
  },
});
