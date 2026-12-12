import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const desktop = dirname(fileURLToPath(import.meta.url));
const repo = join(desktop, "..");

/**
 * Builds the window's contents from the website's own dashboard source
 * (src/app/portfolio). Two Next.js imports are swapped for small stand-ins
 * and the API base becomes the app's local "/api". Tailwind is the same
 * version as the website's (4.2.2), run as a Vite plugin.
 */
export default defineConfig({
  root: join(desktop, "renderer"),
  base: "/",
  publicDir: join(desktop, "renderer/public"),
  plugins: [react(), tailwindcss()],
  // The website's postcss.config.mjs is for Next; the plugin above replaces it.
  css: { postcss: {} },
  resolve: {
    alias: [
      { find: "next/navigation", replacement: join(desktop, "renderer/shims/next-navigation.ts") },
      { find: "next/image", replacement: join(desktop, "renderer/shims/next-image.tsx") },
      { find: /^@\//, replacement: join(repo, "src") + "/" },
    ],
    dedupe: ["react", "react-dom"],
  },
  define: {
    "process.env.NEXT_PUBLIC_API_URL": JSON.stringify("/api"),
  },
  build: {
    outDir: join(desktop, "dist/renderer"),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
});
