import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import webpack from "webpack";
import type { Configuration } from "webpack";
import type { Configuration as DevServerConfiguration } from "webpack-dev-server";
import HtmlWebpackPlugin from "html-webpack-plugin";
import PageRoutesPlugin from "./plugins/webpack-plugin-page-routes.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));

const displayNameLoader = resolve(
  __dirname,
  "plugins/webpack-loader-react-display-name.ts",
);

const htmlTemplate = readFileSync(
  resolve(__dirname, "index.html"),
  "utf8",
).replace(/\s*<script type="module" src="\/src\/main\.tsx"><\/script>/, "");

export default (
  env: Record<string, unknown> | undefined,
  argv: { mode?: Configuration["mode"] },
): Configuration => {
  const isDev = argv.mode !== "production";

  const config: Configuration = {
    mode: isDev ? "development" : "production",
    entry: "./src/main.tsx",
    devtool: isDev ? "source-map" : "hidden-source-map",
    output: {
      path: resolve(__dirname, "dist-webpack"),
      filename: isDev ? "[name].js" : "[name].[contenthash:8].js",
      sourceMapFilename: ".sourcemaps/[file].map",
      publicPath: "/",
      clean: true,
      cssFilename: isDev ? "[name].css" : "[name].[contenthash:8].css",
      cssChunkFilename: isDev ? "[name].css" : "[name].[contenthash:8].css",
    },
    optimization: isDev
      ? {}
      : {
          runtimeChunk: "single",
          splitChunks: { chunks: "all", maxSize: 230 * 1024 },
        },
    experiments: {
      css: true,
    },
    resolve: {
      extensions: [".tsx", ".ts", ".js"],
      alias: {
        "@": resolve(__dirname, "src"),
      },
      extensionAlias: {
        ".js": [".ts", ".tsx", ".js"],
      },
    },
    module: {
      rules: [
        {
          test: /\.tsx$/,
          use: [
            {
              loader: "esbuild-loader",
              options: { loader: "tsx", jsx: "automatic", target: "es2020" },
            },
            ...(isDev ? [] : [displayNameLoader]),
          ],
        },
        {
          test: /\.ts$/,
          use: [
            {
              loader: "esbuild-loader",
              options: { loader: "ts", target: "es2020" },
            },
            ...(isDev ? [] : [displayNameLoader]),
          ],
        },
        {
          test: /\.css$/,
          type: "css/auto",
          use: [
            {
              loader: "postcss-loader",
              options: {
                postcssOptions: { plugins: ["@tailwindcss/postcss"] },
              },
            },
          ],
        },
        {
          test: /\.(svg|png|jpe?g|gif|webp|woff2?)$/,
          type: "asset",
        },
      ],
    },
    plugins: [
      new PageRoutesPlugin(),
      new webpack.DefinePlugin({ __SENTRY_DEMO__: "false" }),
      new HtmlWebpackPlugin({ templateContent: htmlTemplate }),
      new webpack.CopyPlugin({
        patterns: [{ from: "public", to: "." }],
      }),
    ],
  };

  if (env?.WEBPACK_SERVE) {
    const devServer: DevServerConfiguration = {
      port: 5174,
      historyApiFallback: true,
      client: { overlay: false },
      proxy: [
        {
          context: ["/api", "/static"],
          target: process.env.SENTRY_COLLECTOR_URL ?? "http://127.0.0.1:8088",
          changeOrigin: true,
        },
      ],
    };
    config.devServer = devServer;
  }

  return config;
};
