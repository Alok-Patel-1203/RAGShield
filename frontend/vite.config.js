import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Vite config for the RAGShield frontend.
// The React plugin enables JSX transformation and fast HMR during development.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    open: false,
  },
  build: {
    outDir: "dist",
    sourcemap: false,
  },
});
