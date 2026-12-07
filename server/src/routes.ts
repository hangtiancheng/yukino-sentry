import { existsSync, lstatSync, unlinkSync, writeFileSync } from "node:fs";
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
  readTrace,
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
        limit: Math.min(cfg.getConfig().server.body_limit, MAX_REPORT_BYTES),
      });
    } catch (err) {
      if (ctx.res.destroyed) return;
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
          "Payload too large or invalid body, err:" +
          (err instanceof Error ? err.message : String(err)),
      };
      return;
    }

    let events: ReturnType<typeof decodeReportBatch> = null;
    try {
      events = decodeReportBatch(JSON.parse(body.toString("utf8")));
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
    const status = {
      status: "ok",
      timestamp: Math.floor(Date.now() / 1000),
      services: {
        disk: await checkDiskSpace(),
      },
    };
    ctx.body = status;
  });

  router.head("/api/log", (ctx) => {
    ctx.status = 204;
  });

  router.get("/api/logs/files", async (ctx) => {
    ctx.set("Cache-Control", "no-store");
    ctx.body = await listLogFiles();
  });

  router.get("/api/logs/events", async (ctx) => {
    const raw = ctx.query.file;
    const file = typeof raw === "string" && raw !== "" ? raw : "all";

    const etag = computeEventsEtag(file);
    if (etag === null) {
      ctx.status = 400;
      ctx.body = { code: 400, message: "invalid file name" };
      return;
    }
    ctx.set("Cache-Control", "no-cache");
    ctx.set("ETag", etag);
    const ifNoneMatch = ctx.request.header["if-none-match"];
    if (
      typeof ifNoneMatch === "string" &&
      ifNoneMatch
        .split(",")
        .map((tag) => tag.trim())
        .includes(etag)
    ) {
      ctx.status = 304;
      return;
    }

    const result = await readEvents(file);
    if (result === null) {
      ctx.status = 400;
      ctx.body = { code: 400, message: "invalid file name" };
      return;
    }
    ctx.body = result;
  });

  router.get("/api/logs/trace", async (ctx) => {
    const traceId = ctx.query.traceId;
    if (typeof traceId !== "string" || traceId === "") {
      ctx.status = 400;
      ctx.body = { code: 400, message: "traceId query parameter is required" };
      return;
    }
    const raw = ctx.query.file;
    const file = typeof raw === "string" && raw !== "" ? raw : "all";
    const result = await readTrace(traceId, file);
    if (result === null) {
      ctx.status = 400;
      ctx.body = { code: 400, message: "invalid file name" };
      return;
    }
    ctx.set("Cache-Control", "no-store");
    ctx.body = { traceId, ...result };
  });

  app.use(router.routes());
  app.use(router.allowedMethods());
}

async function checkDiskSpace() {
  const logDir = cfg.getConfig().log.dir;

  if (!existsSync(logDir)) {
    return { status: "error", error: `Directory not found: ${logDir}` };
  }

  if (!lstatSync(logDir).isDirectory()) {
    return { status: "error", error: "Log path is not a directory" };
  }

  const testFile = join(logDir, ".health_check");
  try {
    writeFileSync(testFile, "");
    unlinkSync(testFile);
  } catch (err) {
    return {
      status: "warning",
      error:
        "Directory not writable, err:" +
        (err instanceof Error ? err.message : String(err)),
    };
  }

  return { status: "ok", path: logDir };
}
