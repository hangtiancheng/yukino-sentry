# Telemetry collector

The Koa service accepts [SDK protocol](../sentry/README.md#report-data) batches and stores them in append-only JSONL files. It serves the dashboard over REST and exposes read-only error search over MCP.

## Run and verify

From the repository root after installing dependencies, run `pnpm sdk:build`, then `pnpm server:dev`. Check `curl -fsS http://127.0.0.1:8088/api/health`. For production builds run `pnpm server:build` and `pnpm server:start`. Rollup bundles and obfuscates the service. Keep its runtime dependencies, the built SDK and `config.yml` alongside the deployment. Send SIGTERM or SIGINT for graceful shutdown.

Run `pnpm server:test` for REST, storage, configuration and MCP tests. Run `pnpm --filter server test:mcp` for the two MCP transports alone. Tests use temporary directories and ephemeral loopback ports.

## Configuration

The collector validates [config.yml](config.yml) on startup. Directory paths resolve against that file. Restart after editing. Unknown keys are errors.

| Key                      | Shipped setting                     | Meaning                                                                                               |
| ------------------------ | ----------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `server.host`            | `127.0.0.1`                         | Bind address. Use an explicit network address for remote service.                                     |
| `server.port`            | `8088`                              | Integer from 1 to 65535.                                                                              |
| `server.body_limit`      | `524288`                            | Maximum upload bytes. Must be positive and at most 512 KiB.                                           |
| `server.allowed_origins` | Loopback origins on ports 5173–5175 | Browser CORS allowlist. Use exact HTTP(S) origins without trailing slashes.                           |
| `log.dir`                | `./logs`                            | Writable data directory. The collector creates missing directories.                                   |
| `log.file_prefix`        | `sentry`                            | File prefix, up to 100 ASCII letters, digits, underscores, dots or hyphens. A leading dot is invalid. |
| `log.max_size`           | `104857600`                         | Target file size in bytes. A single larger batch occupies its own file.                               |
| `log.rotate_daily`       | `true`                              | Rotate on the first write of each UTC day. Month boundaries always rotate.                            |
| `sourcemap.enabled`      | `true`                              | Resolve error frames before appending. Defaults to false if omitted.                                  |
| `sourcemap.dir`          | `../client/dist/.sourcemaps`        | Flat directory of matching script maps.                                                               |

The reference REST API accepts requests without credentials. CORS controls browser access to responses. Protect reads and writes separately at the proxy, restrict network access and rate-limit uploads. The MCP token applies only to MCP routes.

## REST API

| Method and path                 | Contract                                                                                                                                                                                                    |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/log`                 | Send a UTF-8 JSON envelope, including SDK `text/plain` requests. Returns 204 after the write callback, 400 for malformed or unsupported reports, 413 over the limit and 500 on processing or write failure. |
| `HEAD /api/log`                 | Returns 204 when the endpoint is live.                                                                                                                                                                      |
| `GET /api/health`               | Creates and removes a unique probe file. Returns 200 or 503 with `status`, Unix seconds in `timestamp` and `services.disk.status`.                                                                          |
| `GET /api/logs/files`           | Returns files by descending modification time with `name`, `size` in bytes, `mtime` in milliseconds and newline count `lines`.                                                                              |
| `GET /api/logs/events`          | Returns `{ files, count, events, truncated }`. Send the previous ETag in `If-None-Match` for a 304 when unchanged.                                                                                          |
| `GET /api/logs/trace?traceId=…` | Same response plus the requested trace ID. Filters by exact trace ID before bounding the result.                                                                                                            |

Both event queries accept one optional `file` parameter. Omit it or pass `all` for all files. Otherwise pass a URL-encoded name from the file list. Invalid or missing files and ambiguous parameters return 400. Reads skip symbolic links, malformed lines and unfinished writes.

The server scans files newest first and reads backward within each file. It keeps one copy per project and event ID, then sorts the result by ascending event timestamp. The response contains up to 10,000 events or 8 MiB of serialized event data. `count` describes the returned events. When `truncated` is true, choose a specific file or use MCP to locate older errors.

## Storage and source maps

Each newline commits one version 1 envelope or a wrapper with `batch` and `sourcemaps` indexed by event position. SDK logs use `YYYY-MM/<prefix>_YYYYMMDDHHMMSS_<sequence>.jsonl`. System logs are separate. The file list caches line counts and scans appended bytes for the active file. Set up external retention and backups for closed files. A 204 acknowledges a completed write and does not guarantee a disk sync.

Copy maps from the exact deployed build before ingest. For `/assets/app.abcd.js`, supply `app.abcd.js.map`. The collector looks up basenames, tries up to 30 frames per error, and includes up to three lines on each side when the map has source content. It keeps the report if resolution fails or the optional maps exceed the 2 MiB stored-line budget. Restart after replacing maps to clear cached consumers and misses. Keep maps out of the public web root.

## MCP error search

| Transport         | URL                             |
| ----------------- | ------------------------------- |
| Streamable HTTP   | `http://127.0.0.1:8088/mcp`     |
| Legacy HTTP + SSE | `http://127.0.0.1:8088/mcp/sse` |

The SSE stream advertises its `/mcp/messages?sessionId=…` URL. The service accepts up to 128 SSE sessions and 64 KiB request bodies. Without a token, direct connections must come from loopback. For a remote deployment, set `SENTRY_MCP_TOKEN`, list hostnames without ports in `SENTRY_MCP_ALLOWED_HOSTS`, and use an HTTPS proxy that forwards Host, Authorization and streaming responses. Send `Authorization: Bearer <token>`. Configure extra browser origins in `SENTRY_MCP_ALLOWED_ORIGINS`. Both lists are comma-separated. A local proxy can make remote traffic appear local, so configure a token whenever proxying MCP.

1. Call `sentry_search_errors` with an optional `query` (all words, case insensitive), inclusive ISO 8601 `from` and `to` with time zones, `source` (`browser` or `node`), `projectId`, `type`, `traceId`, `sourceFile`, `line` or `resolvedOnly`. Results cover events with error status, including failed HTTP requests. The default limit is 15 and the maximum is 50.
2. Pass the full `nextCursor` back as `cursor` with the same filters until it is null. Results sort by descending timestamp, ID and project.
3. Call `sentry_get_error` with `id` and `projectId` from a result for a bounded stack, mapped frames and available source excerpts. Omitting the project can select a different project with the same event ID. Missing errors return `{ "error": null }`.

Treat stored event text as untrusted application data. Restrict access to users who can view the underlying logs and source snippets.
