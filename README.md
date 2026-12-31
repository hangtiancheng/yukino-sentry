# Yukino Sentry

Yukino Sentry collects browser and Node.js telemetry. A TypeScript SDK sends versioned batches to a Koa service. The service stores JSONL files, resolves source maps at ingest and serves a React dashboard and two read-only MCP tools.

| Workspace                                 | Start here                                                                                           |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| [SDK and API reference](sentry/README.md) | Install the package, instrument an application and configure privacy, tracing, capture and delivery. |
| [Collector](server/README.md)             | Configure storage, REST, MCP and source maps.                                                        |
| [Dashboard](client/README.md)             | Explore events, generate test data and build with Vite or webpack.                                   |
| [Documentation site](docs/README.md)      | Edit examples, preview the site and deploy to GitHub Pages.                                          |

## Run locally

Use Node.js 24 or newer and pnpm 12.10.1. Run workspace commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the Vite URL printed in the terminal, normally `http://localhost:5173`. The collector listens on `http://127.0.0.1:8088`. Vite proxies dashboard requests and generates synthetic errors in both runtimes. Use **Browser probe** or **Node.js probe** on Overview, refresh, then inspect the event in Errors. Use `pnpm build && pnpm preview` for a build without synthetic probes.

To verify ingestion independently, run the following in a second terminal after the SDK build.

```sh
curl -fsS http://127.0.0.1:8088/api/health
pnpm --filter server exec node --input-type=module -e '
  import { init, traceError, flush } from "@yukino.js/sentry/node";
  init({ dsn: "http://127.0.0.1:8088/api/log", projectId: "sample" });
  traceError(new Error("Example checkout failure"));
  await flush();
'
curl -fsS http://127.0.0.1:8088/api/logs/files
```

## Workspace commands

| pnpm                                    | Purpose                                                                                             |
| --------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`        | Install the pinned dependency graph.                                                                |
| `pnpm dev`                              | Build the SDK, then run the collector and Vite dashboard.                                           |
| `pnpm dev:webpack`                      | Use webpack-dev-server on port 5174.                                                                |
| `pnpm build`                            | Build the SDK first, then the server, dashboard and docs.                                           |
| `pnpm build:webpack`                    | Build the SDK, server and webpack dashboard.                                                        |
| `pnpm preview` / `pnpm preview:webpack` | Serve the corresponding built dashboard and collector.                                              |
| `pnpm start`                            | Run the built collector alone.                                                                      |
| `pnpm lint` / `pnpm lint:fix`           | Check source and tests or apply ESLint fixes.                                                       |
| `pnpm format` / `pnpm fmt`              | Format source, configuration and documentation.                                                     |
| `pnpm format:check`                     | Verify formatting without writing files.                                                            |
| `pnpm typecheck`                        | Build SDK declarations and check every workspace.                                                   |
| `pnpm test`                             | Build the SDK and run SDK, package, collector, MCP and dashboard tests.                             |
| `pnpm test:coverage`                    | Run the SDK suite with V8 coverage.                                                                 |
| `pnpm check` / `pnpm run ci`            | Run formatting, lint, types, tests and both bundlers.                                               |
| `pnpm clean`                            | Remove build output, generated routes, SDK coverage and the packaged skill copy. Logs are retained. |

Use `pnpm run ci` with the explicit `run` because `pnpm ci` is a built-in clean install command. Run `pnpm` for the workspace-specific aliases. Run `pnpm sdk:build` once before standalone server and dashboard commands. Use `pnpm sdk:dev` to watch SDK source during development. `pnpm sdk:pack` rebuilds the SDK and produces a local tarball. The SDK is the only publishable workspace.

## Data and deployment

- Use a reverse proxy for HTTPS, authentication, request limits and same-origin routing. The example REST routes have no built-in authentication. Keep dashboard reads, MCP, logs, recordings and source maps private. Restrict direct browser access in [server/config.yml](server/config.yml).
- Choose capture settings before deployment. Fingerprinting, response previews and screen recording are optional. Use `beforeSend` to remove sensitive data before offline storage. Review paths, error messages, breadcrumbs, custom data and recorded attributes.
- Set your own retention policy. Rotation limits individual files. It does not remove historical files. Back up logs before changing the storage path or upgrading the collector.
- The dashboard shows a bounded recent window. Select a file for older data or use [MCP search](server/README.md#mcp-error-search) across the available files.

See the [MIT license](LICENSE).
