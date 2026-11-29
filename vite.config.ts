import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  // "./" makes the built dist/ work from any subpath (GitHub Pages, Netlify, subfolder, etc.)
  base: "./",
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  server: { host: true, port: 5174 },
  preview: { host: true, port: 4173 },
});
