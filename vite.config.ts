import { defineConfig } from "vite";
import solid from "vite-plugin-solid";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "node:path";

const host = process.env.TAURI_DEV_HOST;
const isDebugBuild = !!process.env.TAURI_DEBUG;

export default defineConfig({
  plugins: [solid(), tailwindcss()],

  resolve: {
    alias: { "~": resolve(__dirname, "src") },
  },

  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? { protocol: "ws", host, port: 1421 }
      : undefined,
    watch: { ignored: ["**/src-tauri/**"] },
  },

  build: {
    target: "esnext",
    minify: isDebugBuild ? false : ("oxc" as const),
    sourcemap: isDebugBuild,
  },

  envPrefix: ["VITE_", "TAURI_"],
});
