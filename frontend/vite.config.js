import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// `--mode demo` builds a version that runs entirely in the browser.
export default defineConfig(({ mode }) => {
  const demo = mode === "demo";
  return {
    plugins: [react()],
    base: demo ? "./" : "/",
    define: { __DEMO__: JSON.stringify(demo) },
    build: { outDir: demo ? "dist-demo" : "dist" },
    server: { port: 5173, fs: { allow: [".."] } },
  };
});
