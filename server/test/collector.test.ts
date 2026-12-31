import assert from "node:assert/strict";
import { once } from "node:events";
import {
  appendFile,
  mkdtemp,
  mkdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import Koa from "koa";
import {
  encodeReportBatch,
  MAX_REPORT_BYTES,
} from "@yukino.js/sentry/protocol";
import { EventType, Status, type ReportData } from "@yukino.js/sentry/node";
import { cfg, ConfigManager } from "../src/config.js";
import { logger } from "../src/logger.js";
import { registerRoutes } from "../src/routes.js";
import {
  errorSearchInput,
  getError,
  searchErrors,
} from "../src/error-search.js";
import { selectFiles, readEvents } from "../src/log-reader.js";

const root = await mkdtemp(join(tmpdir(), "yukino-collector-"));
const logs = join(root, "logs");
const config = join(root, "config.yml");
const event: ReportData = {
  id: "same-id",
  projectId: "a",
  sdkVersion: "1",
  userId: "unknown",
  visitorId: "unknown",
  anonymousId: "unknown",
  name: "Checkout",
  message: "Failed",
  timestamp: 1,
  traceId: "trace",
  status: Status.Error,
  type: EventType.Error,
  url: "",
  payload: {},
};
let server: ReturnType<Koa["listen"]>;
let origin: string;
const request = (path: string, init?: RequestInit) =>
  fetch(origin + path, init);

before(async () => {
  await writeFile(config, "log:\n  dir: logs\n  max_size: 250");
  cfg.load(config);
  assert.equal(cfg.getConfig().log.dir, logs);
  logger.init();
  const app = new Koa();
  registerRoutes(app);
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address === "object");
  origin = "http://127.0.0.1:" + address.port;
});

after(async () => {
  if (server)
    await new Promise<void>((resolve) => server.close(() => resolve()));
  await logger.close();
  await rm(root, { recursive: true, force: true });
});

test("rejects invalid configuration before applying it", async () => {
  const manager = new ConfigManager();
  const original = manager.getConfig();
  for (const bad of [
    "server: { port: 0 }",
    "log: { file_prefix: ../bad }",
    "log: { max_size: -2 }",
    "server: { allowed_origins: wrong }",
    "sourcemap: { enabled: 'no' }",
    "unknown: 1",
  ]) {
    await writeFile(config, bad);
    assert.throws(() => manager.load(config));
    assert.equal(manager.getConfig(), original);
  }
});

test("isolates concurrent health probes and preserves existing files", async () => {
  const sentinel = join(logs, ".health_check");
  await writeFile(sentinel, "keep");
  const checks = await Promise.all(
    Array.from({ length: 8 }, () => request("/api/health")),
  );
  for (const response of checks) assert.equal(response.status, 200);
  assert.equal(await readFile(sentinel, "utf8"), "keep");
  assert.equal((await request("/api/log", { method: "HEAD" })).status, 204);
});

test("rejects invalid reports and ambiguous file or trace queries", async () => {
  for (const body of ["", "{", "[]", '{"version":2}'])
    assert.equal(
      (await request("/api/log", { method: "POST", body })).status,
      400,
    );
  assert.equal(
    (
      await request("/api/log", {
        method: "POST",
        body: "x".repeat(MAX_REPORT_BYTES + 1),
      })
    ).status,
    413,
  );
  for (const query of [
    "events?file=../bad",
    "events?file=all&file=all",
    "trace",
    "trace?traceId=x&traceId=y",
  ])
    assert.equal((await request("/api/logs/" + query)).status, 400);
});

test("rotates before crossing the size threshold and scopes retry IDs by project", async () => {
  const post = async (item: ReportData) =>
    assert.equal(
      (
        await request("/api/log", {
          method: "POST",
          body: encodeReportBatch([item]),
        })
      ).status,
      204,
    );
  await post(event);
  const initial = await request("/api/logs/events");
  const etag = initial.headers.get("etag");
  assert(etag);
  assert.equal((await initial.json()).count, 1);
  const headers = { "If-None-Match": etag };
  assert.equal((await request("/api/logs/events", { headers })).status, 304);
  await post({ ...event, projectId: "b", traceId: "other" });
  await post(event);
  const updated = await request("/api/logs/events", { headers });
  assert.equal(updated.status, 200);
  assert.equal((await updated.json()).count, 2);
  const files = await (await request("/api/logs/files")).json();
  assert.equal(files.length, 3);
  for (const file of files) assert.equal(file.lines, 1);
  assert.equal(
    (await (await request("/api/logs/trace?traceId=other")).json()).count,
    1,
  );
  const first = await searchErrors(errorSearchInput.parse({ limit: 1 }));
  assert(first.nextCursor);
  const second = await searchErrors(
    errorSearchInput.parse({ limit: 1, cursor: first.nextCursor }),
  );
  assert.deepEqual(
    [...first.errors, ...second.errors].map((item) => item.projectId),
    ["b", "a"],
  );
  assert.equal(
    (await getError(event.id, undefined, "b")).error?.traceId,
    "other",
  );
});

test("handles multibyte, multi-block records, partial appends and symlinks", async () => {
  const dir = join(logs, "2024-01");
  await mkdir(dir);
  const name = "2024-01/sentry_large.jsonl";
  const path = join(logs, name);
  const data = "雪".repeat(60000);
  const line = encodeReportBatch([{ ...event, payload: { extra: data } }]);
  await writeFile(path, "malformed\n" + line);
  async function read() {
    const files = await selectFiles(name);
    assert(files);
    return readEvents(files);
  }
  assert.equal((await read()).count, 0);
  await appendFile(path, "\n");
  assert.equal((await read()).events[0].payload.extra, data);
  await symlink(path, join(dir, "sentry_link.jsonl"));
  await symlink(dir, join(logs, "2024-02"));
  assert.equal(await selectFiles("2024-01/sentry_link.jsonl"), null);
  assert.equal(await selectFiles("2024-02/sentry_large.jsonl"), null);
});

test("bounds dashboard results while finding old traces outside the window", async () => {
  const dir = join(logs, "2023-10");
  await mkdir(dir);
  const name = "2023-10/sentry_limit.jsonl";
  const payload = { extra: "x".repeat(480000) };
  const lines = Array.from({ length: 20 }, (_, index) =>
    encodeReportBatch([
      {
        ...event,
        payload,
        id: String(index),
        traceId: index ? "recent" : "old",
      },
    ]),
  );
  await writeFile(join(logs, name), lines.join("\n") + "\n");
  const files = await selectFiles(name);
  assert(files);
  const result = await readEvents(files);
  assert(result.truncated);
  assert(result.count > 0 && result.count < lines.length);
  assert.equal(result.events.at(-1)?.id, "19");
  assert.deepEqual(
    (await readEvents(files, "old")).events.map((item) => item.id),
    ["0"],
  );
});
