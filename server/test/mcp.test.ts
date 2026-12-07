import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import Koa from "koa";
import {
  Client,
  SSEClientTransport,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { encodeReportBatch } from "@yukino.js/sentry/protocol";
import { EventType, Status, type ReportData } from "@yukino.js/sentry/node";

import { errorSearchOutput } from "../src/error-search.js";
import { cfg } from "../src/config.js";
import { logger } from "../src/logger.js";
import { destroyLogCache, initLogCache } from "../src/log-reader.js";
import { registerMcp } from "../src/mcp.js";
import { registerRoutes } from "../src/routes.js";
import { destroySourcemap, initSourcemap } from "../src/source-map.js";

const now = Date.parse("2026-07-18T13:30:00Z");
const token = "test-monitoring-token";
const requestInit = { headers: { Authorization: `Bearer ${token}` } };
let url: URL;
let root: string;
let listener: ReturnType<Koa["listen"]>;
let closeMcp: () => Promise<void>;
let previousToken: string | undefined;

const browser: ReportData = {
  id: "browser-checkout",
  type: EventType.Error,
  status: Status.Error,
  name: "https://app.test/assets/unmapped-entry.js",
  message: "Payment rejected",
  timestamp: now,
  traceId: "checkout-browser-trace",
  projectId: "storefront",
  sdkVersion: "0.0.3",
  url: "https://app.test/checkout",
  userId: "unknown",
  visitorId: "unknown",
  anonymousId: "unknown",
  payload: {
    line: 1,
    column: 1,
    extra:
      "Error: Payment rejected\n    at handle (https://app.test/assets/checkout.min.js:1:1)",
  },
};

const node: ReportData = {
  ...browser,
  id: "node-payment",
  name: "TypeError",
  message: "Payment batch rejected by writer",
  timestamp: now + 1000,
  traceId: "payment-node-trace",
  projectId: "payments-worker",
  url: "",
  runtime: { name: "node", version: "v24.0.0", platform: "linux", arch: "x64" },
  payload: { extra: "TypeError: Payment batch rejected by writer" },
};

before(async () => {
  root = await mkdtemp(join(tmpdir(), "yukino-mcp-"));
  const maps = join(root, "maps");
  await mkdir(maps);
  await writeFile(
    join(maps, "checkout.min.js.map"),
    JSON.stringify({
      version: 3,
      file: "checkout.min.js",
      sources: ["src/checkout.ts"],
      names: ["processPayment"],
      mappings: "AAEAA",
      sourcesContent: [
        "const amount = total();\nconst payment = send(amount);\nthrow new Error('Payment rejected');\n",
      ],
    }),
  );
  await writeFile(
    join(root, "config.yml"),
    JSON.stringify({
      log: { dir: join(root, "logs") },
      sourcemap: { enabled: true, dir: maps },
    }),
  );
  cfg.load(join(root, "config.yml"));
  logger.init();
  initLogCache();
  initSourcemap(cfg.getConfig().sourcemap);
  previousToken = process.env.SENTRY_MCP_TOKEN;
  process.env.SENTRY_MCP_TOKEN = token;
  const app = new Koa();
  closeMcp = registerMcp(app);
  registerRoutes(app);
  listener = app.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const address = listener.address();
  assert(address && typeof address === "object");
  url = new URL(`http://127.0.0.1:${address.port}`);
  const response = await fetch(new URL("/api/log", url), {
    method: "POST",
    body: encodeReportBatch([browser, node]),
  });
  assert.equal(response.status, 204);
});

after(async () => {
  await closeMcp?.();
  if (listener) {
    listener.closeAllConnections();
    await new Promise<void>((resolve) => listener.close(() => resolve()));
  }
  logger.close();
  destroyLogCache();
  destroySourcemap();
  if (previousToken === undefined) delete process.env.SENTRY_MCP_TOKEN;
  else process.env.SENTRY_MCP_TOKEN = previousToken;
  if (root) await rm(root, { recursive: true, force: true });
});

test("checks authorization and origin before handling remote MCP", async () => {
  const unauthorized = await fetch(new URL("/mcp", url));
  assert.equal(unauthorized.status, 401);
  const invalidOrigin = await fetch(new URL("/mcp", url), {
    headers: { ...requestInit.headers, Origin: "https://invalid.example" },
  });
  assert.equal(invalidOrigin.status, 403);
});

const transports = [
  [
    "Streamable HTTP",
    () =>
      new StreamableHTTPClientTransport(new URL("/mcp", url), { requestInit }),
  ],
  [
    "HTTP + SSE",
    () => new SSEClientTransport(new URL("/mcp/sse", url), { requestInit }),
  ],
] as const;

for (const [name, open] of transports) {
  test(`${name} searches persisted errors and returns mapped source`, async () => {
    const client = new Client({
      name: "monitoring-verifier",
      version: "1.0.0",
    });
    try {
      await client.connect(open());
      const tools = await client.listTools();
      assert.deepEqual(tools.tools.map((tool) => tool.name).sort(), [
        "sentry_get_error",
        "sentry_search_errors",
      ]);
      assert(tools.tools.every((tool) => tool.annotations?.readOnlyHint));

      async function search(args: Record<string, unknown>) {
        const result = await client.callTool({
          name: "sentry_search_errors",
          arguments: args,
        });
        assert(!result.isError, JSON.stringify(result));
        return errorSearchOutput.parse(result.structuredContent);
      }

      const mapped = await search({
        query: "payment checkout",
        sourceFile: "src/checkout.ts",
        line: 3,
        resolvedOnly: true,
        from: "2026-07-18T13:29:59Z",
        to: "2026-07-18T13:30:00Z",
      });
      assert.deepEqual(
        mapped.errors.map((error) => error.id),
        ["browser-checkout"],
      );
      assert.deepEqual(mapped.errors[0].mappedFrames[0], {
        source: "src/checkout.ts",
        line: 3,
        column: 0,
        functionName: "processPayment",
      });

      const backend = await search({
        source: "node",
        projectId: "payments-worker",
        traceId: "payment-node-trace",
        type: "Error",
      });
      assert.deepEqual(
        backend.errors.map((error) => error.id),
        ["node-payment"],
      );
      const absent = await search({ query: "unmatched-text" });
      assert.equal(absent.errors.length, 0);
      const first = await search({ query: "payment", limit: 1 });
      assert.deepEqual(
        first.errors.map((error) => error.id),
        ["node-payment"],
      );
      assert(first.nextCursor);
      const second = await search({
        query: "payment",
        limit: 1,
        cursor: first.nextCursor,
      });
      assert.deepEqual(
        second.errors.map((error) => error.id),
        ["browser-checkout"],
      );

      const detail = await client.callTool({
        name: "sentry_get_error",
        arguments: { id: "browser-checkout" },
      });
      assert.match(
        JSON.stringify(detail.structuredContent),
        /throw new Error\('Payment rejected'\)/,
      );
      const missing = await client.callTool({
        name: "sentry_get_error",
        arguments: { id: "missing" },
      });
      assert.deepEqual(missing.structuredContent, { error: null });

      const file = logger.getCurrentSdkLogName();
      assert(file);
      const raw = JSON.parse(await readFile(join(root, "logs", file), "utf8"));
      assert.equal(raw.batch.version, 1);
      assert.equal(raw.sourcemaps["0"].frames[0].resolved, false);
      assert(raw.sourcemaps["0"].frames[1].resolved);
    } finally {
      await client.close();
    }
  });
}

test("dashboard reads count a retried upload only once", async () => {
  const retry = await fetch(new URL("/api/log", url), {
    method: "POST",
    body: encodeReportBatch([browser]),
  });
  assert.equal(retry.status, 204);
  const response = await fetch(new URL("/api/logs/events", url));
  assert.equal(response.status, 200);
  const { count, events } = await response.json();
  assert.equal(count, 2);
  assert.deepEqual(
    events.map((event: { id: string }) => event.id),
    ["browser-checkout", "node-payment"],
  );
});
