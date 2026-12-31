import { lstat, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { cfg } from "./config.js";
import { logger } from "./logger.js";
import { countLines, readNewest, type LogSnapshot } from "./log-tailer.js";

const MONTH = /^\d{4}-(?:0[1-9]|1[0-2])$/;
const MAX_EVENTS = 10000;
const MAX_EVENT_BYTES = 8 * 1024 * 1024;
const counts = new Map<
  string,
  { ino: number; size: number; mtime: number; lines: number }
>();

function missing(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

function validName(name: string) {
  const [month, base, other] = name.split("/");
  return (
    other === undefined &&
    MONTH.test(month) &&
    !!base &&
    base.startsWith(cfg.getConfig().log.file_prefix + "_") &&
    /^[\w.-]+\.jsonl$/.test(base)
  );
}

async function snapshot(name: string): Promise<LogSnapshot | undefined> {
  const fullPath = join(cfg.getConfig().log.dir, name);
  try {
    const stat = await lstat(fullPath);
    if (stat.isFile())
      return {
        name,
        fullPath,
        size: stat.size,
        mtime: stat.mtimeMs,
        ino: stat.ino,
      };
  } catch (error) {
    if (!missing(error)) throw error;
  }
}

export async function selectFiles(file = "all"): Promise<LogSnapshot[] | null> {
  const { dir } = cfg.getConfig().log;
  if (file !== "all" && !validName(file)) return null;
  const files: LogSnapshot[] = [];
  for (const month of await readdir(dir, { withFileTypes: true })) {
    if (!month.isDirectory() || !MONTH.test(month.name)) continue;
    if (file !== "all" && !file.startsWith(month.name + "/")) continue;
    try {
      for (const base of await readdir(join(dir, month.name), {
        withFileTypes: true,
      })) {
        const name = month.name + "/" + base.name;
        if (
          !base.isFile() ||
          !validName(name) ||
          (file !== "all" && file !== name)
        )
          continue;
        const entry = await snapshot(name);
        if (entry) files.push(entry);
      }
    } catch (error) {
      if (!missing(error)) throw error;
    }
  }
  if (file !== "all" && !files.length) return null;
  return files.sort(
    (a, b) =>
      b.mtime - a.mtime ||
      b.name.localeCompare(a.name, "en", { numeric: true }),
  );
}

export async function listLogFiles() {
  const files = (await selectFiles()) ?? [];
  const names = new Set(files.map((file) => file.name));
  for (const name of counts.keys()) if (!names.has(name)) counts.delete(name);
  const result = [];
  for (const entry of files) {
    const { name, size, mtime, ino } = entry;
    const prev = counts.get(name);
    let lines = 0;
    try {
      if (
        prev &&
        ino === prev.ino &&
        size === prev.size &&
        mtime === prev.mtime
      )
        lines = prev.lines;
      else if (
        prev &&
        ino === prev.ino &&
        size > prev.size &&
        name === logger.getCurrentSdkLogName()
      ) {
        lines = prev.lines + (await countLines(entry, prev.size));
      } else lines = await countLines(entry, 0);
    } catch (error) {
      if (missing(error)) continue;
      throw error;
    }
    counts.set(name, { size, mtime, ino, lines });
    result.push({ name, size, mtime, lines });
  }
  return result;
}

export function computeEventsEtag(files: LogSnapshot[]) {
  const hash = createHash("sha256").update(JSON.stringify(files)).digest("hex");
  return `"${hash}"`;
}

export async function* iterateLogEvents(
  signal?: AbortSignal,
  files?: LogSnapshot[],
) {
  signal?.throwIfAborted();
  for (const entry of files ?? (await selectFiles()) ?? []) {
    try {
      for await (const event of readNewest(entry, signal)) {
        signal?.throwIfAborted();
        yield event;
      }
    } catch (error) {
      if (!missing(error)) throw error;
    }
  }
}

export async function readEvents(
  files: LogSnapshot[],
  traceId?: string,
  signal?: AbortSignal,
) {
  const events = [];
  const seen = new Set<string>();
  let remaining = MAX_EVENT_BYTES;
  let truncated = false;
  for await (const event of iterateLogEvents(signal, files)) {
    if (traceId !== undefined && event.traceId !== traceId) continue;
    const key = JSON.stringify([event.projectId, event.id]);
    if (seen.has(key)) continue;
    remaining -= Buffer.byteLength(JSON.stringify(event)) + 1;
    if (remaining < 0 || events.length >= MAX_EVENTS) {
      truncated = true;
      break;
    }
    seen.add(key);
    events.push(event);
  }
  events.reverse().sort((a, b) => a.timestamp - b.timestamp);
  return {
    files: files.map((entry) => entry.name),
    count: events.length,
    events,
    truncated,
  };
}
