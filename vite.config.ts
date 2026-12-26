import { defineConfig } from "vite";

export default defineConfig({
  optimizeDeps: {
    // Prevent Vite from prebundling the linked local package into
    // node_modules/.vite/deps, which can otherwise serve stale code.
    exclude: ["fra.ktu.red-component"],
  },
});
