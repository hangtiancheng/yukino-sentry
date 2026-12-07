import { decodeReportBatch, MAX_REPORT_BYTES } from "../protocol.js";
import { Buffer } from "node:buffer";
import { join } from "node:path";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  type WriteStream,
} from "node:fs";

export const DEFAULT_MOCK_DSN = "/sentry";

export interface MockRequest {
  url?: string | undefined;
  method?: string | undefined;
  on(event: "data" | "end", listener: (chunk?: unknown) => void): unknown;
}

export interface MockResponse {
  statusCode: number;
  setHeader(name: string, value: string): unknown;
  end(body?: string): unknown;
}

export type MockMiddleware = (
  req: MockRequest,
  res: MockResponse,
  next: () => void,
) => void;

export type ReportEnricher = (records: unknown) => Promise<unknown>;

export interface LogStreamHandle {
  fileStream: WriteStream;
  logFile: string;
}

export function createLogStream(): LogStreamHandle {
  const logsDir = join(process.cwd(), "logs");
  if (!existsSync(logsDir)) {
    mkdirSync(logsDir, { recursive: true });
  }
  const timestamp = new Date().toISOString().replace(/[-:.]/g, "").slice(0, 14);
  const logFile = join(logsDir, `sentry_${timestamp}.jsonl`);
  const fileStream = createWriteStream(logFile, { flags: "a" });
  fileStream.on("error", (error) =>
    console.error("[sentry] dev log write failed", error),
  );
  return { fileStream, logFile };
}

export function closeLogStream(fileStream: WriteStream): void {
  if (!fileStream.destroyed) {
    fileStream.end();
  }
}

export function createMockMiddleware(
  url: string,
  fileStream: WriteStream,
  enrich?: ReportEnricher,
): MockMiddleware {
  return (req, res, next) => {
    if (req.url !== url || req.method !== "POST") {
      next();
      return;
    }
    const chunks: Buffer[] = [];
    let bytes = 0;
    const limit = MAX_REPORT_BYTES;
    req.on("data", (chunk) => {
      if (bytes > limit) return;
      if (typeof chunk !== "string" && !(chunk instanceof Uint8Array)) return;
      const buffer =
        typeof chunk === "string"
          ? Buffer.from(chunk, "utf8")
          : Buffer.from(chunk);
      bytes += buffer.byteLength;
      if (bytes <= limit) chunks.push(buffer);
    });
    req.on("end", async () => {
      if (bytes > limit) {
        res.statusCode = 413;
        res.end();
        return;
      }
      let reports: ReturnType<typeof decodeReportBatch> = null;
      try {
        reports = decodeReportBatch(
          JSON.parse(Buffer.concat(chunks).toString("utf8")),
        );
      } catch {
        // Skip malformed telemetry.
      }
      if (!reports) {
        res.statusCode = 400;
        res.end();
        return;
      }
      let record = JSON.stringify(reports);
      if (enrich) {
        try {
          record = JSON.stringify(await enrich(reports));
        } catch {
          // Store the decoded events when source-map resolution fails.
        }
      }
      fileStream.write(record + "\n", (error) => {
        res.statusCode = error ? 500 : 204;
        res.end();
      });
    });
  };
}
