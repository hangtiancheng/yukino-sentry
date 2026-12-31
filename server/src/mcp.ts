import { timingSafeEqual } from "node:crypto";
import type Koa from "koa";
import getRawBody from "raw-body";
import type { z } from "zod";
import { toNodeHandler } from "@modelcontextprotocol/node";
import {
  createMcpHandler,
  McpServer,
  type CallToolResult,
} from "@modelcontextprotocol/server";
import { SSEServerTransport } from "@modelcontextprotocol/server-legacy/sse";
import type { JSONRPCErrorResponseSchema } from "@modelcontextprotocol/core";
import {
  errorDetailInput,
  errorDetailOutput,
  errorSearchInput,
  errorSearchOutput,
  getError,
  searchErrors,
} from "./error-search.js";

const MAX_REQUEST_BYTES = 64 * 1024;
const paths = new Set(["/mcp", "/mcp/sse", "/mcp/messages"]);
const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
const loopbackHosts = ["127.0.0.1", "localhost", "[::1]"];
const loopbackAddresses = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

function respond(payload: Record<string, unknown>): CallToolResult {
  return {
    structuredContent: payload,
    content: [{ type: "text", text: JSON.stringify(payload) }],
  };
}

function makeServer() {
  const server = new McpServer(
    { name: "yukino-sentry-mcp-server", version: "1.0.0" },
    {
      instructions:
        "Search stored monitoring errors first, then get an event by ID for original source snippets when available.",
    },
  );
  server.registerTool(
    "sentry_search_errors",
    {
      description:
        "Search stored Browser and Node.js errors by keyword, time, project, runtime, trace ID, and original mapped source location. Results are newest first.",
      inputSchema: errorSearchInput,
      outputSchema: errorSearchOutput,
      annotations: readOnly,
    },
    async (input, context) =>
      respond(await searchErrors(input, context.mcpReq.signal)),
  );
  server.registerTool(
    "sentry_get_error",
    {
      description:
        "Read one error by event ID, including its stack, resolved original locations, and source snippets where available.",
      inputSchema: errorDetailInput,
      outputSchema: errorDetailOutput,
      annotations: readOnly,
    },
    async ({ id, projectId }, context) =>
      respond(await getError(id, context.mcpReq.signal, projectId)),
  );
  return server;
}

function parseList(value: string | undefined): string[] {
  return (
    value
      ?.split(",")
      .map((item) => item.trim())
      .filter(Boolean) ?? []
  );
}

function getHostName(host: string): string {
  if (!host || !/^(?:\[[0-9a-f:.]+\]|[\w.-]+)(?::\d+)?$/i.test(host)) return "";
  try {
    return new URL(`http://${host}`).hostname;
  } catch {
    return "";
  }
}

function isAuthorized(ctx: Koa.Context, token: Buffer | undefined): boolean {
  if (!token) return loopbackAddresses.has(ctx.req.socket.remoteAddress ?? "");
  const header = ctx.get("authorization");
  if (!header.startsWith("Bearer ")) return false;
  const received = Buffer.from(header.slice(7));
  return received.length === token.length && timingSafeEqual(received, token);
}

function reject(ctx: Koa.Context, status: number, message: string): void {
  ctx.status = status;
  const error: z.input<typeof JSONRPCErrorResponseSchema.shape.error> = {
    code: -32000,
    message,
  };
  ctx.body = { jsonrpc: "2.0", error, id: null };
}

export function registerMcp(app: Koa): () => Promise<void> {
  const handler = createMcpHandler(makeServer, {
    maxRequestBodySize: MAX_REQUEST_BYTES,
  });
  const http = toNodeHandler(handler, {
    maxRequestBodySize: MAX_REQUEST_BYTES,
  });
  const sessions = new Map<string, SSEServerTransport>();
  const allowedHosts = new Set([
    ...loopbackHosts,
    ...parseList(process.env.SENTRY_MCP_ALLOWED_HOSTS).map((host) =>
      host.toLowerCase(),
    ),
  ]);
  const allowedOrigins = new Set(
    parseList(process.env.SENTRY_MCP_ALLOWED_ORIGINS),
  );
  const secret = process.env.SENTRY_MCP_TOKEN?.trim();
  const token = secret ? Buffer.from(secret) : undefined;

  app.use(async (ctx, next) => {
    if (!paths.has(ctx.path)) return next();
    const { host } = ctx;
    const origin = ctx.get("origin");
    if (
      !allowedHosts.has(getHostName(host)) ||
      (origin &&
        origin !== `http://${host}` &&
        origin !== `https://${host}` &&
        !allowedOrigins.has(origin))
    ) {
      reject(ctx, 403, "MCP Host or Origin is not allowed");
      return;
    }
    if (origin) {
      ctx.vary("Origin");
      ctx.set("Access-Control-Allow-Origin", origin);
      ctx.set(
        "Access-Control-Expose-Headers",
        "Mcp-Session-Id, MCP-Protocol-Version, WWW-Authenticate",
      );
    }
    if (ctx.method === "OPTIONS") {
      ctx.set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
      ctx.set(
        "Access-Control-Allow-Headers",
        "Authorization, Content-Type, MCP-Protocol-Version, Mcp-Session-Id, Mcp-Method, Mcp-Name, Last-Event-ID",
      );
      ctx.status = 204;
      return;
    }
    if (!isAuthorized(ctx, token)) {
      ctx.set("WWW-Authenticate", 'Bearer realm="yukino-sentry"');
      reject(ctx, 401, "MCP authorization required");
      return;
    }
    if (ctx.path === "/mcp") {
      ctx.respond = false;
      await http(ctx.req, ctx.res);
      return;
    }

    if (ctx.path === "/mcp/sse" && ctx.method === "GET") {
      if (sessions.size >= 128) {
        reject(ctx, 503, "Too many active MCP SSE sessions");
        return;
      }
      const transport = new SSEServerTransport("/mcp/messages", ctx.res);
      sessions.set(transport.sessionId, transport);
      ctx.res.once("close", () => sessions.delete(transport.sessionId));
      ctx.respond = false;
      try {
        await makeServer().connect(transport);
      } catch (error) {
        sessions.delete(transport.sessionId);
        await transport.close();
        throw error;
      }
      return;
    }
    if (ctx.path === "/mcp/messages" && ctx.method === "POST") {
      const sessionId = ctx.query.sessionId;
      if (typeof sessionId !== "string") {
        reject(ctx, 400, "Expected a sessionId in the query string");
        return;
      }
      const transport = sessions.get(sessionId);
      if (!transport) {
        reject(ctx, 404, "MCP SSE session not found");
        return;
      }
      let body: unknown;
      try {
        body = JSON.parse(
          await getRawBody(ctx.req, {
            encoding: "utf8",
            limit: MAX_REQUEST_BYTES,
          }),
        );
      } catch (error) {
        const tooLarge =
          !!error &&
          typeof error === "object" &&
          "status" in error &&
          error.status === 413;
        reject(
          ctx,
          tooLarge ? 413 : 400,
          tooLarge ? "MCP request is too large" : "Invalid JSON-RPC body",
        );
        return;
      }
      ctx.respond = false;
      await transport.handlePostMessage(ctx.req, ctx.res, body);
      return;
    }
    ctx.set(
      "Allow",
      ctx.path === "/mcp/sse" ? "GET, OPTIONS" : "POST, OPTIONS",
    );
    reject(ctx, 405, "Method not allowed");
  });

  return async () => {
    await Promise.allSettled([
      handler.close(),
      ...[...sessions.values()].map((transport) => transport.close()),
    ]);
    sessions.clear();
  };
}
