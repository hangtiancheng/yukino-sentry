import { z } from "zod";
import { iterateLogEvents } from "./log-reader.js";

const frameSchema = z.object({
  resolved: z.boolean(),
  url: z.string(),
  line: z.number(),
  column: z.number(),
  func: z.string().optional(),
  source: z.string().optional(),
  originalLine: z.number().optional(),
  originalColumn: z.number().optional(),
  name: z.string().optional(),
  snippet: z
    .array(
      z.object({
        line: z.number(),
        code: z.string(),
        highlight: z.boolean(),
      }),
    )
    .optional(),
});

const storedErrorSchema = z.object({
  id: z.string().min(1),
  status: z.literal("Error"),
  timestamp: z.number().int().min(0).max(8.64e15),
  type: z.string(),
  name: z.string(),
  message: z.string(),
  projectId: z.string(),
  traceId: z.string(),
  url: z.string().optional(),
  runtime: z
    .object({ name: z.literal("node"), version: z.string() })
    .optional(),
  payload: z
    .object({
      extra: z.unknown().optional(),
      stack: z.string().optional(),
    })
    .optional(),
  sourcemap: z.object({ frames: z.array(frameSchema) }).optional(),
});

type StoredError = z.infer<typeof storedErrorSchema>;

const cursorSchema = z.object({
  timestamp: z.number().int().nonnegative(),
  id: z.string().min(1).max(128),
  projectId: z.string().max(8192),
});

const sourceSchema = z.enum(["browser", "node"]);
const timeSchema = z.iso.datetime({ offset: true });
const filterText = z.string().trim().min(1).max(256);

export const errorSearchInput = z
  .object({
    query: filterText
      .optional()
      .describe(
        "All whitespace-separated words must match, ignoring case. Searches messages, stacks, and generated and original frame paths and function names.",
      ),
    from: timeSchema
      .optional()
      .describe(
        "Inclusive start time, as an ISO 8601 timestamp with a timezone.",
      ),
    to: timeSchema
      .optional()
      .describe(
        "Inclusive end time, as an ISO 8601 timestamp with a timezone.",
      ),
    source: sourceSchema.optional().describe("Runtime filter."),
    projectId: z.string().max(8192).optional().describe("Exact project ID."),
    type: filterText
      .optional()
      .describe("Exact event type such as Error, React, or fetch."),
    traceId: filterText.optional().describe("Exact trace ID."),
    sourceFile: filterText
      .optional()
      .describe("Case-insensitive substring in an original Source Map path."),
    line: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("Exact original source line."),
    resolvedOnly: z
      .boolean()
      .default(false)
      .describe("Require a frame successfully resolved through a Source Map."),
    limit: z.number().int().min(1).max(50).default(15),
    cursor: cursorSchema
      .optional()
      .describe(
        "Pass nextCursor from the previous search with the same filters.",
      ),
  })
  .refine(
    ({ from, to }) => !from || !to || Date.parse(from) <= Date.parse(to),
    {
      path: ["from"],
      message: "from must be at or before to",
    },
  );

const mappedFrameSummary = z.object({
  source: z.string(),
  line: z.number().optional(),
  column: z.number().optional(),
  functionName: z.string().optional(),
});

const summarySchema = z.object({
  id: z.string(),
  timestamp: z.string(),
  type: z.string(),
  name: z.string(),
  message: z.string(),
  source: sourceSchema,
  projectId: z.string(),
  traceId: z.string(),
  mappedFrames: z.array(mappedFrameSummary),
});

export const errorSearchOutput = z.object({
  errors: z.array(summarySchema),
  nextCursor: cursorSchema.nullable(),
});

export const errorDetailInput = z.object({
  projectId: z
    .string()
    .max(8192)
    .optional()
    .describe(
      "Project ID from the search result, to disambiguate shared event IDs.",
    ),
  id: z
    .string()
    .min(1)
    .max(128)
    .describe("Event ID returned by sentry_search_errors."),
});

export const errorDetailOutput = z.object({
  error: summarySchema
    .extend({
      url: z.string().optional(),
      nodeVersion: z.string().optional(),
      stack: z.string().optional(),
      frames: z.array(frameSchema),
    })
    .nullable(),
});

function fromLog(value: unknown): StoredError | undefined {
  if (
    !value ||
    typeof value !== "object" ||
    !("status" in value) ||
    value.status !== "Error"
  )
    return;
  const result = storedErrorSchema.safeParse(value);
  if (result.success) return result.data;
}

function getSource(error: StoredError): "browser" | "node" {
  return error.runtime ? "node" : "browser";
}

function getStack(error: StoredError): string | undefined {
  const details = error.payload;
  if (details?.stack) return details.stack;
  const extra = details?.extra;
  if (typeof extra === "string") return extra;
  if (
    extra &&
    typeof extra === "object" &&
    "stack" in extra &&
    typeof extra.stack === "string"
  )
    return extra.stack;
}

function reportSummary(error: StoredError): z.output<typeof summarySchema> {
  return {
    id: error.id,
    timestamp: new Date(error.timestamp).toISOString(),
    type: error.type,
    name: error.name.slice(0, 300),
    message: error.message.slice(0, 1000),
    source: getSource(error),
    projectId: error.projectId,
    traceId: error.traceId,
    mappedFrames: (error.sourcemap?.frames ?? [])
      .filter((frame) => frame.resolved && frame.source)
      .slice(0, 3)
      .map((frame) => ({
        source: frame.source?.slice(0, 512) ?? "",
        line: frame.originalLine,
        column: frame.originalColumn,
        functionName: (frame.name ?? frame.func)?.slice(0, 160),
      })),
  };
}

function compareNewest(
  a: { timestamp: number; id: string; projectId: string },
  b: { timestamp: number; id: string; projectId: string },
): number {
  return (
    b.timestamp - a.timestamp ||
    (a.id < b.id
      ? 1
      : a.id > b.id
        ? -1
        : a.projectId < b.projectId
          ? 1
          : a.projectId > b.projectId
            ? -1
            : 0)
  );
}

export async function searchErrors(
  input: z.output<typeof errorSearchInput>,
  signal?: AbortSignal,
): Promise<z.output<typeof errorSearchOutput>> {
  const from = input.from ? Date.parse(input.from) : 0;
  const to = input.to ? Date.parse(input.to) : Infinity;
  const words = input.query?.toLowerCase().split(/\s+/) ?? [];
  const sourceFile = input.sourceFile?.toLowerCase();
  const hits: StoredError[] = [];
  for await (const event of iterateLogEvents(signal)) {
    signal?.throwIfAborted();
    const error = fromLog(event);
    if (
      !error ||
      error.timestamp < from ||
      error.timestamp > to ||
      (input.cursor && compareNewest(error, input.cursor) <= 0) ||
      (input.source && input.source !== getSource(error)) ||
      (input.projectId !== undefined && input.projectId !== error.projectId) ||
      (input.type && input.type !== error.type) ||
      (input.traceId && input.traceId !== error.traceId)
    )
      continue;

    const frames = error.sourcemap?.frames ?? [];
    if (input.resolvedOnly || sourceFile || input.line !== undefined) {
      const matchingFrame = frames.some(
        (frame) =>
          frame.resolved &&
          (!sourceFile || frame.source?.toLowerCase().includes(sourceFile)) &&
          (input.line === undefined || input.line === frame.originalLine),
      );
      if (!matchingFrame) continue;
    }
    if (words.length) {
      const searchable = [
        error.name,
        error.message,
        error.type,
        error.projectId,
        error.url,
        getStack(error),
        ...frames.flatMap((frame) => [
          frame.source,
          frame.url,
          frame.name,
          frame.func,
        ]),
      ]
        .join("\n")
        .toLowerCase();
      if (!words.every((word) => searchable.includes(word))) continue;
    }
    const tail = hits.at(-1);
    if (hits.length > input.limit && tail && compareNewest(error, tail) >= 0)
      continue;
    if (
      hits.some(
        (hit) => hit.id === error.id && hit.projectId === error.projectId,
      )
    )
      continue;
    const index = hits.findIndex((hit) => compareNewest(error, hit) < 0);
    if (index < 0) hits.push(error);
    else hits.splice(index, 0, error);
    if (hits.length > input.limit + 1) hits.pop();
  }
  const page = hits.slice(0, input.limit);
  const last = page.at(-1);
  return {
    errors: page.map(reportSummary),
    nextCursor:
      hits.length > input.limit && last
        ? { timestamp: last.timestamp, id: last.id, projectId: last.projectId }
        : null,
  };
}

export async function getError(
  id: string,
  signal?: AbortSignal,
  projectId?: string,
): Promise<z.output<typeof errorDetailOutput>> {
  for await (const event of iterateLogEvents(signal)) {
    signal?.throwIfAborted();
    if (
      event &&
      typeof event === "object" &&
      "id" in event &&
      event.id === id &&
      (projectId === undefined || projectId === event.projectId)
    ) {
      const error = fromLog(event);
      if (!error) continue;
      return {
        error: {
          ...reportSummary(error),
          url: error.url,
          nodeVersion: error.runtime?.version,
          stack: getStack(error)?.slice(0, 8192),
          frames: (error.sourcemap?.frames ?? []).slice(0, 20).map((frame) => ({
            ...frame,
            snippet: frame.snippet
              ?.slice(0, 7)
              .map((line) => ({ ...line, code: line.code.slice(0, 384) })),
          })),
        },
      };
    }
  }
  return { error: null };
}
