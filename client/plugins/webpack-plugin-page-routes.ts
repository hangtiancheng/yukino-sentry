import { join } from "node:path";
import type { Compiler, WebpackPluginInstance } from "webpack";
import { generateRoutes } from "./page-routes.ts";

const PLUGIN_NAME = "PageRoutesPlugin";

export default class PageRoutesPlugin implements WebpackPluginInstance {
  apply(compiler: Compiler): void {
    const pagesDir = join(compiler.context, "src", "pages");
    const outputFile = join(compiler.context, "src", "generated", "routes.tsx");

    compiler.hooks.beforeCompile.tap(PLUGIN_NAME, () => {
      generateRoutes(pagesDir, outputFile);
    });

    compiler.hooks.afterCompile.tap(PLUGIN_NAME, (compilation) => {
      compilation.contextDependencies.add(pagesDir);
    });
  }
}
