import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import { brand } from "./src/config/brand.ts";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    { name: "brand-html", transformIndexHtml: (html) => html.replaceAll("%APP_NAME%", brand.name) },
  ],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    globals: true,
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["src/test/setup.ts"],
  },
});
