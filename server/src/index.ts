import { once } from "node:events";
import { fileURLToPath } from "node:url";
import cors from "@koa/cors";
import Koa from "koa";
import { cfg } from "./config.js";
import { logger } from "./logger.js";
import { registerMcp } from "./mcp.js";
import { registerRoutes } from "./routes.js";
import { initSourcemap, destroySourcemap } from "./source-map.js";

async function startup() {
  cfg.load(fileURLToPath(new URL("../config.yml", import.meta.url)));
  const {
    server: { port, host, allowed_origins },
    sourcemap,
  } = cfg.getConfig();
  logger.init();
  initSourcemap(sourcemap);
  const app = new Koa();
  const closeMcp = registerMcp(app);
  app.use(
    cors({
      origin: (ctx) => {
        const origin = ctx.get("Origin");
        if (allowed_origins.includes("*")) return "*";
        return allowed_origins.includes(origin) ? origin : "";
      },
      allowMethods: ["POST", "OPTIONS", "GET", "HEAD"],
      allowHeaders: [
        "Content-Type",
        "Authorization",
        "If-None-Match",
        "traceparent",
      ],
      exposeHeaders: ["Retry-After", "ETag"],
    }),
  );
  registerRoutes(app);

  const server = app.listen(port, host);
  await once(server, "listening");
  logger.getInfoLogger()?.info({ host, port }, "Collector listening");

  let closing = false;
  async function shutdown() {
    if (closing) return;
    closing = true;
    const deadline = setTimeout(() => server.closeAllConnections(), 10000);
    deadline.unref();
    try {
      const closed = new Promise<void>((resolve) =>
        server.close(() => resolve()),
      );
      await Promise.all([closeMcp(), closed]);
      destroySourcemap();
      logger.getInfoLogger()?.info("Server stopped");
      await logger.close();
    } catch (error) {
      console.error("Shutdown failed", error);
      process.exitCode = 1;
    } finally {
      clearTimeout(deadline);
    }
  }
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

startup().catch(async (error) => {
  console.error("Collector startup failed", error);
  process.exitCode = 1;
  await logger.close();
});
