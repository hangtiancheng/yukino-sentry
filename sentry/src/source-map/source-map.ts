import { SourceMapConsumer } from "source-map";
import { z } from "zod";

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

export type MapLoader = (url: string) => Promise<unknown>;

const sourceMapSchema = z.object({
  version: z.union([z.number(), z.string()]),
  sources: z.array(z.string().nullable()),
  names: z.array(z.string()),
  mappings: z.string(),
});

const reportRecordSchema = z.looseObject({
  type: z.string().optional(),
  name: z.string().optional(),
  payload: z
    .looseObject({
      line: z.number().optional(),
      column: z.number().optional(),
      extra: z.unknown().optional(),
      stack: z.unknown().optional(),
    })
    .optional(),
});

const MAX_FRAMES = 30;
const SNIPPET_CONTEXT = 3;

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

export function splitScriptUrl(url: string): {
  pathname: string;
  search: string;
} {
  try {
    const parsed = new URL(url);
    return { pathname: parsed.pathname, search: parsed.search };
  } catch {
    const queryIndex = url.search(/[?#]/);
    if (queryIndex !== -1) {
      return {
        pathname: url.slice(0, queryIndex),
        search: url.slice(queryIndex),
      };
    }
    return { pathname: url, search: "" };
  }
}

export async function resolveFrame(
  loadMap: MapLoader,
  frame: RawFrame,
): Promise<ResolvedFrame> {
  const fallback: ResolvedFrame = { resolved: false, ...frame };
  try {
    const map = await loadMap(frame.url);
    if (!sourceMapSchema.safeParse(map).success) return fallback;

    return await SourceMapConsumer.with(
      JSON.stringify(map),
      null,
      (consumer) => {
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
          ...(pos.name !== null ? { name: pos.name } : {}),
          ...(pos.column !== null ? { originalColumn: pos.column } : {}),
          ...(content ? { snippet: buildSnippet(content, pos.line) } : {}),
        };
        return resolvedFrame;
      },
    );
  } catch {
    return fallback;
  }
}

const errorExtraSchema = z.looseObject({ stack: z.string().optional() });

function stackOf(payload: { extra?: unknown; stack?: unknown }): string | null {
  if (typeof payload.stack === "string") return payload.stack;
  if (typeof payload.extra === "string") return payload.extra;
  const extra = errorExtraSchema.safeParse(payload.extra);
  if (extra.success && typeof extra.data.stack === "string")
    return extra.data.stack;
  return null;
}

async function enrichRecord(
  loadMap: MapLoader,
  record: unknown,
): Promise<unknown> {
  const parsed = reportRecordSchema.safeParse(record);
  if (!parsed.success) return record;
  const rec = parsed.data;
  const payload = rec.payload;
  if (!payload) return record;

  const stack = stackOf(payload);
  const raw = stack ? parseStack(stack) : [];
  const script = rec.name ? splitScriptUrl(rec.name).pathname : undefined;
  if (
    (rec.type === "Error" || rec.type === "Event unhandledrejection") &&
    rec.name &&
    typeof payload.line === "number" &&
    payload.line > 0 &&
    typeof payload.column === "number" &&
    payload.column > 0 &&
    !raw.some(
      (frame) =>
        splitScriptUrl(frame.url).pathname === script &&
        frame.line === payload.line &&
        frame.column === payload.column,
    )
  ) {
    raw.unshift({ url: rec.name, line: payload.line, column: payload.column });
  }
  const frames: ResolvedFrame[] = [];
  for (const frame of raw.slice(0, MAX_FRAMES)) {
    frames.push(await resolveFrame(loadMap, frame));
  }

  if (frames.length === 0) return record;
  return { ...rec, sourcemap: { frames } };
}

export async function enrichReportData(
  loadMap: MapLoader,
  records: unknown,
): Promise<unknown> {
  if (!Array.isArray(records)) return records;
  const enriched: unknown[] = [];
  for (const record of records) {
    enriched.push(await enrichRecord(loadMap, record));
  }
  return enriched;
}
