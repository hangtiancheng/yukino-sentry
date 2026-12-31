import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { SourceMapConsumer } from "source-map";
import { z } from "zod";
import type { SourcemapConfig } from "./config.js";

export interface RawFrame {
  url: string;
  line: number;
  column: number;
  func?: string;
}

export interface SnippetLine {
  line: number;
  code: string;
  highlight: boolean;
}

export interface ResolvedFrame {
  resolved: boolean;
  url: string;
  line: number;
  column: number;
  func?: string;
  source?: string;
  originalLine?: number;
  originalColumn?: number;
  name?: string;
  snippet?: SnippetLine[];
}

const MAX_CONSUMERS = 50;
const NEGATIVE_TTL_MS = 60000;
const MAX_MISSES = 500;
const MAX_FRAMES = 30;
const SNIPPET_CONTEXT = 3;
const SAFE_FILENAME = /^[A-Za-z0-9._-]+$/;

let config: SourcemapConfig = { enabled: false, dir: "./sourcemaps" };
const consumers = new Map<string, SourceMapConsumer>();
const negativeCache = new Map<string, number>();
const pendingConsumers = new Map<string, Promise<SourceMapConsumer | null>>();

export function initSourcemap(cfg: SourcemapConfig): void {
  destroySourcemap();
  config = { ...cfg };
}

export function isSourcemapEnabled(): boolean {
  return config.enabled;
}

export function destroySourcemap(): void {
  for (const consumer of consumers.values()) {
    consumer.destroy();
  }
  config = { ...config, enabled: false };
  pendingConsumers.clear();
  consumers.clear();
  negativeCache.clear();
}

function scriptBasename(url: string): string | null {
  let pathname = url;
  try {
    pathname = new URL(url).pathname;
  } catch {
    const queryIndex = pathname.search(/[?#]/);
    if (queryIndex !== -1) {
      pathname = pathname.slice(0, queryIndex);
    }
  }
  const name = basename(pathname);
  if (!name || !SAFE_FILENAME.test(name)) return null;
  return name;
}

function getConsumer(name: string): Promise<SourceMapConsumer | null> {
  const cached = consumers.get(name);
  if (cached) {
    consumers.delete(name);
    consumers.set(name, cached);
    return Promise.resolve(cached);
  }

  const negativeUntil = negativeCache.get(name);
  if (negativeUntil !== undefined) {
    if (Date.now() < negativeUntil) return Promise.resolve(null);
    negativeCache.delete(name);
  }

  const existing = pendingConsumers.get(name);
  if (existing) return existing;
  const task = loadConsumer(name, config).finally(() => {
    if (pendingConsumers.get(name) === task) pendingConsumers.delete(name);
  });
  pendingConsumers.set(name, task);
  return task;
}

async function loadConsumer(
  name: string,
  source: SourcemapConfig,
): Promise<SourceMapConsumer | null> {
  const mapPath = join(config.dir, `${name}.map`);
  let consumer: SourceMapConsumer;
  try {
    const raw = await readFile(mapPath, "utf-8");
    consumer = await new SourceMapConsumer(JSON.parse(raw));
  } catch {
    if (source !== config) return null;
    if (negativeCache.size >= MAX_MISSES) {
      const oldest = negativeCache.keys().next().value;
      if (oldest !== undefined) negativeCache.delete(oldest);
    }
    negativeCache.set(name, Date.now() + NEGATIVE_TTL_MS);
    return null;
  }

  if (source !== config) {
    consumer.destroy();
    return null;
  }
  if (consumers.size >= MAX_CONSUMERS) {
    const oldestKey = consumers.keys().next().value;
    if (oldestKey !== undefined) {
      consumers.get(oldestKey)?.destroy();
      consumers.delete(oldestKey);
    }
  }
  consumers.set(name, consumer);
  return consumer;
}

function buildSnippet(content: string, line: number): SnippetLine[] {
  const lines = content.split("\n");
  const start = Math.max(1, line - SNIPPET_CONTEXT);
  const end = Math.min(lines.length, line + SNIPPET_CONTEXT);
  const snippet: SnippetLine[] = [];
  for (let i = start; i <= end; i++) {
    snippet.push({
      line: i,
      code: lines[i - 1]?.slice(0, 1024) ?? "",
      highlight: i === line,
    });
  }
  return snippet;
}

export async function resolveFrame(frame: RawFrame): Promise<ResolvedFrame> {
  const fallback: ResolvedFrame = { resolved: false, ...frame };
  try {
    const name = scriptBasename(frame.url);
    if (!name) return fallback;

    const consumer = await getConsumer(name);
    if (!consumer) return fallback;

    const pos = consumer.originalPositionFor({
      line: frame.line,
      column: Math.max(0, frame.column - 1),
    });
    if (pos.source === null || pos.line === null) return fallback;

    const content = consumer.sourceContentFor(pos.source, true);
    const resolvedFrame: ResolvedFrame = {
      ...fallback,
      resolved: true,
      source: pos.source,
      originalLine: pos.line,
    };
    if (pos.column !== null) resolvedFrame.originalColumn = pos.column;
    if (pos.name !== null) resolvedFrame.name = pos.name;
    if (content) resolvedFrame.snippet = buildSnippet(content, pos.line);
    return resolvedFrame;
  } catch {
    return fallback;
  }
}

const CHROME_FRAME = /^\s*at (?:(.+?)\s+)?\(?(\S+?):(\d+):(\d+)\)?\s*$/;
const FIREFOX_FRAME = /^\s*(?:(.*?)@)?(\S+?):(\d+):(\d+)\s*$/;

export function parseStack(stack: string): RawFrame[] {
  const frames: RawFrame[] = [];
  for (const rawLine of stack.slice(0, 32768).split("\n", 128)) {
    if (frames.length >= MAX_FRAMES) break;
    if (rawLine.length > 2048) continue;
    const match = CHROME_FRAME.exec(rawLine) ?? FIREFOX_FRAME.exec(rawLine);
    if (!match) continue;
    const [, func, url, line, column] = match;
    if (!url || !line || !column) continue;
    const frame: RawFrame = {
      url,
      line: Number.parseInt(line, 10),
      column: Number.parseInt(column, 10),
    };
    if (
      !Number.isSafeInteger(frame.line) ||
      !Number.isSafeInteger(frame.column) ||
      frame.line < 1 ||
      frame.column < 1
    )
      continue;
    if (func) frame.func = func;
    frames.push(frame);
  }
  return frames;
}

const errorRecordSchema = z.object({
  type: z.string(),
  status: z.literal("Error"),
  name: z.string(),
  payload: z.object({
    line: z.number().int().positive().optional().catch(undefined),
    column: z.number().int().positive().optional().catch(undefined),
    stack: z.string().optional(),
    extra: z
      .union([z.string(), z.looseObject({ stack: z.string().optional() })])
      .optional()
      .catch(undefined),
  }),
});

export async function enrichReportRecord(record: unknown): Promise<void> {
  const parsed = errorRecordSchema.safeParse(record);
  if (!parsed.success || !record || typeof record !== "object") return;
  const { type, name, payload } = parsed.data;
  const stack =
    payload.stack ??
    (typeof payload.extra === "string" ? payload.extra : payload.extra?.stack);
  const raw = stack ? parseStack(stack) : [];
  const script = name.split(/[?#]/, 1)[0];
  if (
    (type === "Error" || type === "Event unhandledrejection") &&
    name &&
    payload.line !== undefined &&
    payload.column !== undefined &&
    !raw.some(
      (frame) =>
        frame.url.split(/[?#]/, 1)[0] === script &&
        frame.line === payload.line &&
        frame.column === payload.column,
    )
  ) {
    raw.unshift({ url: name, line: payload.line, column: payload.column });
  }
  const frames: ResolvedFrame[] = [];
  for (const frame of raw.slice(0, MAX_FRAMES)) {
    frames.push(await resolveFrame(frame));
  }

  if (frames.some((frame) => frame.resolved)) {
    Object.assign(record, { sourcemap: { frames } });
  }
}
