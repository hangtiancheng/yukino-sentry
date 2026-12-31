import { fileURLToPath } from "node:url";
import type { Config } from "prettier";
import type { PluginOptions } from "prettier-plugin-tailwindcss";

const config: Config & PluginOptions = {
  tailwindStylesheet: "./src/index.css",
  plugins: [fileURLToPath(import.meta.resolve("prettier-plugin-tailwindcss"))],
};

export default config;
