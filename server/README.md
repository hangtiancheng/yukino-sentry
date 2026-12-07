# server

The Yukino Sentry **report-ingest server** — a Koa 3 service that receives data
from the [`@yukino.js/sentry`](../sentry) SDK, persists it as JSONL logs, and
serves it to the [dashboard](../client) over REST and to agents over MCP.

## Endpoints

| Method | Path               | Description                                                          |
| ------ | ------------------ | -------------------------------------------------------------------- |
| `POST` | `/api/log`         | Validate and append an SDK telemetry envelope.                       |
| `HEAD` | `/api/log`         | Ingest endpoint liveness check.                                      |
| `GET`  | `/api/health`      | Health check.                                                        |
| `GET`  | `/api/logs/files`  | List log files with name, size, mtime, and line count.               |
| `GET`  | `/api/logs/events` | Read events from a file (`?file=<name \| all>`), flattened & sorted. |

## MCP for agents

| Transport       | Endpoint                        |
| --------------- | ------------------------------- |
| Streamable HTTP | `http://127.0.0.1:8088/mcp`     |
| HTTP + SSE      | `http://127.0.0.1:8088/mcp/sse` |

Legacy SSE clients open the stream and post messages to the session URL advertised by the server. With no token configured, MCP accepts loopback connections. For a remote host, set `SENTRY_MCP_TOKEN` and add the host name to the comma-separated `SENTRY_MCP_ALLOWED_HOSTS`. Send the token as an `Authorization: Bearer …` header over HTTPS. `SENTRY_MCP_ALLOWED_ORIGINS` adds allowed cross-origin browser clients. Configure reverse proxies to pass the original Host and keep SSE responses unbuffered.

The read-only `sentry_search_errors` tool accepts case-insensitive keywords across messages, stacks, and frame names. Filters include inclusive ISO 8601 `from` and `to`, `source` (`browser` or `node`), `projectId`, `type`, `traceId`, `sourceFile`, and original source `line`. Set `resolvedOnly: true` to restrict results to errors that have at least one mapped frame. Use `nextCursor` in the next request to page through results.

Call `sentry_get_error` with a result's `id` for its stack, original lines, and available source snippets. Enable `sourcemap.enabled` and put matching build maps in `sourcemap.dir` before ingesting errors. The collector saves compact JSONL batches with source-map results alongside them.

Run `pnpm --filter server test:mcp` after building the SDK to verify both transports with the official MCP client.

## Storage

The ingest API accepts the versioned envelope published by `@yukino.js/sentry/protocol`. A successful POST returns 204 after the JSONL write completes. Invalid envelopes receive 400 and requests beyond the configured byte limit receive 413. The dashboard API returns events with common fields at the top level and event-specific values under `payload`.

## Highlights

- **Incremental tailing** — the active (still-append) log file is read by an
  incremental tailer that parses only newly appended bytes, avoiding full re-reads
  on every poll.
- **Immutable-rotated caching** — rotated files are parsed once and cached in an
  `@yukino.js/cache` group (LRU + single-flight), keyed by file size, mtime, and a
  hash of the file name.
- **Source-map resolution** — when enabled, minified stack frames are resolved back
  to original source locations using the client build's `.sourcemaps`.
- **Structured logging** — `pino`-based debug/info/error/warn loggers feeding the
  `log/` directory.

## Configuration

Configured via `config.yml` (schema-validated with `zod`):

```yaml
server:
  port: 8088
  body_limit: 1048576 # 1 MB
  allowed_origins: # CORS allow-list
    - "http://localhost:5173"

log:
  dir: ./logs
  max_size: 104857600
  file_prefix: sentry
  rotate_daily: true

sourcemap:
  enabled: true
  dir: ../client/dist/.sourcemaps
```

## Getting started

Run from the repository root:

```sh
pnpm install
pnpm --filter @yukino.js/sentry build
pnpm server:dev
```

| Command                          | Description                    |
| -------------------------------- | ------------------------------ |
| `pnpm server:dev`                | Dev server (watch)             |
| `pnpm --filter server build`     | Bundle & obfuscate with Rollup |
| `pnpm --filter server start`     | Run bundled output             |
| `pnpm --filter server typecheck` | Type-check without emitting    |

The production build bundles `src/` into a single `dist/index.js`. Runtime
dependencies stay external in `node_modules`, while application code is
minified and obfuscated (`javascript-obfuscator`) with all strings moved into an
encoded string array. No source maps or declaration files are emitted, so
`dist/` contains no readable application source.

## Layout

```
server/
├── src/
│   ├── index.ts        # Koa app bootstrap (CORS + routes)
│   ├── routes.ts       # REST + SSE endpoints
│   ├── log-reader.ts   # read side of the log pipeline
│   ├── log-tailer.ts   # incremental active-file tailing
│   ├── source-map.ts   # minified frame -> source resolution
│   ├── logger.ts       # pino logger + JSONL writer
│   └── config.ts       # config.yml loading + zod validation
├── rollup.config.js    # single-file build + source protection
└── config.yml
```
