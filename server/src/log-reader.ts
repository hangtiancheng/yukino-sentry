import {
  createReadStream,
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { destroyGroup, newGroup, type Group } from "@yukino.js/cache";
import { z } from "zod";
import { cfg } from "./config.js";
import { logger } from "./logger.js";
import { ActiveLogTailer, parseJsonlLine } from "./log-tailer.js";

const MONTH_DIR_PATTERN = /^\d{4}-\d{2}$/;

const GROUP_NAME = "sdk-logs";
const CACHE_MAX_BYTES = 64 * 1024 * 1024;

export interface LogFileInfo {
  name: string;
  size: number;
  mtime: number;
  lines: number;
}

export interface LogEventsResult {
  files: string[];
  count: number;
  events: unknown[];
}

const parsedLogFileSchema = z.object({
  lines: z.number(),
  events: z.array(z.unknown()),
});

type ParsedLogFile = z.infer<typeof parsedLogFileSchema>;

let logGroup: Group | null = null;

const activeTailer = new ActiveLogTailer();

export function initLogCache(): void {
  logGroup = newGroup(GROUP_NAME, CACHE_MAX_BYTES, async (_ctx, key) => {
    const name = key.slice(0, key.indexOf("|"));
    const fullPath = safeLogPath(name);
    if (fullPath === null) throw new Error(`invalid log cache key: ${key}`);
    return Buffer.from(JSON.stringify(parseLogFile(fullPath)));
  });
}

export function destroyLogCache(): void {
  destroyGroup(GROUP_NAME);
  logGroup = null;
  activeTailer.clear();
}

function isSdkLogName(name: string): boolean {
  const segments = name.split("/");
  if (segments.length !== 2) return false;
  const [month, base] = segments;
  if (!MONTH_DIR_PATTERN.test(month)) return false;
  const prefix = `${cfg.getConfig().log.file_prefix}_`;
  return base.startsWith(prefix) && /^[\w.-]+\.jsonl$/.test(base);
}

function safeLogPath(name: string): string | null {
  if (!isSdkLogName(name)) return null;
  const logsDir = cfg.getConfig().log.dir;
  const fullPath = resolve(logsDir, name);
  if (!fullPath.startsWith(resolve(logsDir) + "/")) return null;
  return fullPath;
}

function parseLogFile(fullPath: string): ParsedLogFile {
  const events: unknown[] = [];
  let lines = 0;
  let content: string;
  try {
    content = readFileSync(fullPath, "utf-8");
  } catch {
    return { lines, events };
  }
  for (const line of content.split("\n")) {
    lines += parseJsonlLine(line, events);
  }
  return { lines, events };
}

interface LogFileStat {
  name: string;
  fullPath: string;
  size: number;
  mtime: number;
}

function listLogFileStats(): LogFileStat[] {
  const logsDir = cfg.getConfig().log.dir;
  if (!existsSync(logsDir)) return [];

  const files: LogFileStat[] = [];
  for (const month of readdirSync(logsDir)) {
    if (!MONTH_DIR_PATTERN.test(month)) continue;
    const monthDir = join(logsDir, month);
    if (!statSync(monthDir).isDirectory()) continue;

    for (const base of readdirSync(monthDir)) {
      const name = `${month}/${base}`;
      if (!isSdkLogName(name)) continue;
      const fullPath = join(monthDir, base);
      const stats = statSync(fullPath);
      if (!stats.isFile()) continue;
      files.push({ name, fullPath, size: stats.size, mtime: stats.mtimeMs });
    }
  }
  return files;
}

async function loadParsedFile(entry: LogFileStat): Promise<ParsedLogFile> {
  if (entry.name === logger.getCurrentSdkLogName()) {
    try {
      const snapshot = activeTailer.read(
        entry.name,
        entry.fullPath,
        entry.size,
      );
      return { lines: snapshot.lines, events: snapshot.events };
    } catch {
      // fall through to parsing the file from disk
    }
  }

  if (!logGroup) return parseLogFile(entry.fullPath);

  const key = `${entry.name}|${entry.size}|${entry.mtime}`;
  try {
    const view = await logGroup.get(new AbortController().signal, key);
    return parsedLogFileSchema.parse(JSON.parse(view.toString()));
  } catch {
    return parseLogFile(entry.fullPath);
  }
}

export async function listLogFiles(): Promise<LogFileInfo[]> {
  const entries = listLogFileStats();
  const files: LogFileInfo[] = [];
  for (const entry of entries) {
    files.push({
      name: entry.name,
      size: entry.size,
      mtime: entry.mtime,
      lines: (await loadParsedFile(entry)).lines,
    });
  }
  return files.sort((a, b) => b.mtime - a.mtime);
}

function timestampOf(value: unknown): number {
  if (!value || typeof value !== "object" || !("timestamp" in value)) return 0;
  return typeof value.timestamp === "number" ? value.timestamp : 0;
}

function statRequestedFiles(
  file: string,
): { names: string[]; entries: LogFileStat[] } | null {
  if (file === "all") {
    const entries = listLogFileStats().sort((a, b) =>
      a.name < b.name ? -1 : 1,
    );
    return { names: entries.map((entry) => entry.name), entries };
  }
  const fullPath = safeLogPath(file);
  if (fullPath === null) return null;
  try {
    const stats = statSync(fullPath);
    return {
      names: [file],
      entries: [
        { name: file, fullPath, size: stats.size, mtime: stats.mtimeMs },
      ],
    };
  } catch {
    return { names: [file], entries: [] };
  }
}

export function computeEventsEtag(file: string): string | null {
  const requested = statRequestedFiles(file);
  if (requested === null) return null;
  const parts = requested.entries.map(
    (entry) => `${entry.name}:${entry.size}:${entry.mtime}`,
  );
  const hash = createHash("sha1").update(parts.join("|")).digest("hex");
  return `"${hash}"`;
}

export async function* iterateLogEvents(
  signal?: AbortSignal,
): AsyncGenerator<unknown> {
  for (const entry of listLogFileStats()) {
    signal?.throwIfAborted();
    // Snapshot each file's extent so sustained ingestion cannot prolong a search.
    if (!entry.size) continue;
    const stream = createReadStream(entry.fullPath, {
      end: entry.size - 1,
      encoding: "utf8",
      signal,
    });
    let remainder = "";
    try {
      for await (const chunk of stream) {
        const lines = (remainder + String(chunk)).split("\n");
        remainder = lines.pop() ?? "";
        for (const line of lines) {
          signal?.throwIfAborted();
          const events: unknown[] = [];
          parseJsonlLine(line, events);
          yield* events;
        }
      }
      if (remainder) {
        signal?.throwIfAborted();
        const events: unknown[] = [];
        parseJsonlLine(remainder, events);
        yield* events;
      }
    } catch (error) {
      if (!(
        error instanceof Error &&
        "code" in error &&
        error.code === "ENOENT"
      ))
        throw error;
    } finally {
      stream.destroy();
    }
  }
}

export async function readEvents(
  file: string,
): Promise<LogEventsResult | null> {
  const requested = statRequestedFiles(file);
  if (requested === null) return null;

  const events: unknown[] = [];
  const seen = new Set<string>();
  for (const entry of requested.entries) {
    for (const event of (await loadParsedFile(entry)).events) {
      if (
        event &&
        typeof event === "object" &&
        "id" in event &&
        typeof event.id === "string" &&
        event.id
      ) {
        const projectId =
          "projectId" in event && typeof event.projectId === "string"
            ? event.projectId
            : "";
        const key = JSON.stringify([projectId, event.id]);
        if (seen.has(key)) continue;
        seen.add(key);
      }
      events.push(event);
    }
  }

  events.sort((a, b) => timestampOf(a) - timestampOf(b));

  return { files: requested.names, count: events.length, events };
}

const traceRecordSchema = z.looseObject({ traceId: z.string().catch("") });

export async function readTrace(
  traceId: string,
  file: string,
): Promise<LogEventsResult | null> {
  const result = await readEvents(file);
  if (result === null) return null;
  const events = result.events.filter((event) => {
    const parsed = traceRecordSchema.safeParse(event);
    return parsed.success && parsed.data.traceId === traceId;
  });
  return { files: result.files, count: events.length, events };
}
