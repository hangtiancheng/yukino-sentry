import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

const DEFAULT_BASE = "/yukino-sentry/";

export default defineConfig(({ command, isPreview }) => ({
  base:
    process.env.DOCS_BASE ??
    (command === "build" || isPreview ? DEFAULT_BASE : "/"),
  plugins: [tailwindcss()],

  esbuild: {
    jsx: "automatic",
    jsxImportSource: "@yukino.js/lit-jsx",
    tsconfigRaw: {
      compilerOptions: {
        experimentalDecorators: true,
        useDefineForClassFields: false,
      },
    },
  },

  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
}));
