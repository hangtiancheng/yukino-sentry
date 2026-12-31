import { randomUUID } from "node:crypto";
import { open, unlink } from "node:fs/promises";
import { join } from "node:path";
import Router from "@koa/router";
import getRawBody from "raw-body";
import {
  decodeReportBatch,
  MAX_REPORT_BYTES,
} from "@yukino.js/sentry/protocol";
import type Koa from "koa";
import { encodeStoredReports } from "./stored-report.js";
import { cfg } from "./config.js";
import { logger } from "./logger.js";
import {
  listLogFiles,
  readEvents,
  selectFiles,
  computeEventsEtag,
} from "./log-reader.js";
import { enrichReportRecord, isSourcemapEnabled } from "./source-map.js";

export function registerRoutes(app: Koa) {
  const router = new Router();

  router.post("/api/log", async (ctx) => {
    ctx.res.on("error", () => {});

    let body: Buffer;
    try {
      body = await getRawBody(ctx.req, {
        length: ctx.request.length ?? undefined,
        limit: Math.min(cfg.getConfig().server.body_limit, MAX_REPORT_BYTES),
      });
    } catch (err) {
      if (ctx.res.destroyed) return;
      ctx.req.resume();
      ctx.status =
        typeof err === "object" &&
        err !== null &&
        "status" in err &&
        err.status === 413
          ? 413
          : 400;
      ctx.body = {
        code: ctx.status,
        message:
          ctx.status === 413 ? "Payload too large" : "Invalid request body",
      };
      return;
    }

    let events: ReturnType<typeof decodeReportBatch> = null;
    try {
      events = decodeReportBatch(
        JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(body)),
      );
    } catch {
      // Malformed JSON and unsupported envelopes are both invalid reports.
    }
    if (!events) {
      ctx.status = 400;
      ctx.body = { code: 400, message: "Invalid telemetry envelope" };
      return;
    }

    try {
      if (isSourcemapEnabled()) {
        for (const event of events) await enrichReportRecord(event);
      }
      await logger.writeSdkLog(encodeStoredReports(events));
    } catch (error) {
      const errorLogger = logger.getErrorLogger();
      if (errorLogger) {
        errorLogger.error(`Failed to write log: ${error}`);
      }
      if (ctx.res.destroyed) return;
      ctx.status = 500;
      ctx.body = { code: 500, message: "Failed to process log" };
      return;
    }

    ctx.status = 204;
  });

  router.get("/api/health", async (ctx) => {
    const disk = await checkDiskSpace();
    ctx.set("Cache-Control", "no-store");
    ctx.status = disk.status === "ok" ? 200 : 503;
    ctx.body = {
      status: disk.status,
      timestamp: Math.floor(Date.now() / 1000),
      services: {
        disk,
      },
    };
  });

  router.head("/api/log", (ctx) => {
    ctx.status = 204;
  });

  router.get("/api/logs/files", async (ctx) => {
    ctx.set("Cache-Control", "no-store");
    ctx.body = await listLogFiles();
  });

  for (const path of ["/api/logs/events", "/api/logs/trace"]) {
    router.get(path, async (ctx) => {
      const trace = path.endsWith("/trace");
      const { file = "all", traceId } = ctx.query;
      if (
        trace &&
        (typeof traceId !== "string" || !traceId.trim() || traceId.length > 128)
      ) {
        ctx.throw(400, "A single traceId is required");
      }
      const files = typeof file === "string" ? await selectFiles(file) : null;
      if (!files) return ctx.throw(400, "Invalid or missing log file");
      ctx.set("Cache-Control", trace ? "no-store" : "private, no-cache");
      if (!trace) {
        const etag = computeEventsEtag(files);
        ctx.set("ETag", etag);
        if (
          ctx
            .get("If-None-Match")
            .split(",")
            .some((tag) => {
              const value = tag.trim().replace(/^W\//, "");
              return value === "*" || value === etag;
            })
        ) {
          ctx.status = 304;
          return;
        }
      }
      const controller = new AbortController();
      ctx.res.once("close", () => controller.abort());
      try {
        const result = await readEvents(
          files,
          trace && typeof traceId === "string" ? traceId : undefined,
          controller.signal,
        );
        ctx.body = trace ? { traceId, ...result } : result;
      } catch (error) {
        if (!controller.signal.aborted) throw error;
      }
    });
  }

  app.use(router.routes());
  app.use(router.allowedMethods());
}

async function checkDiskSpace() {
  const path = join(cfg.getConfig().log.dir, ".health-" + randomUUID());
  try {
    const handle = await open(path, "wx", 0o600);
    try {
      await handle.writeFile("ok");
    } finally {
      await handle.close();
      await unlink(path);
    }
    return { status: "ok" };
  } catch {
    return { status: "error" };
  }
}
