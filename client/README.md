# Telemetry dashboard

The React 19 dashboard reads the [collector API](../server/README.md) and uses the local SDK. Install dependencies at the [workspace root](../README.md) and run `pnpm dev`. Open the URL printed by Vite. For a running collector, use `pnpm sdk:build` followed by `pnpm client:dev`.

## Explore a report

1. Use **Browser probe** or **Node.js probe** on Overview during Vite development. These generate real reports. Point them at a development collector. The probes and recording of the dashboard itself are disabled in production and webpack. The dashboard still reports its own errors, page views, interactions and performance under `dashboard-browser`.
2. Choose a log file and a runtime in the dashboard. Automatic refresh defaults to five seconds. A manual refresh starts a new read. An unchanged ETag keeps the current results.
3. Use Errors for exceptions, breadcrumbs, mapped frames and the ten most recent recordings. Replay needs a screen record and a usable rrweb snapshot. Use Behavior for visits, dwell and interactions, Network for HTTP calls and Performance for timing data.
4. When the response is truncated, select a narrower file or query the collector directly. Charts and totals describe the loaded events. The file list counts stored JSONL lines, each of which can contain multiple reports.

## Commands

Run these from the repository root after building the SDK.

| Action           | Vite                  | webpack                       |
| ---------------- | --------------------- | ----------------------------- |
| Development      | `pnpm client:dev`     | `pnpm client:dev:webpack`     |
| Production build | `pnpm client:build`   | `pnpm client:build:webpack`   |
| Local preview    | `pnpm client:preview` | `pnpm client:preview:webpack` |
| Output           | `client/dist`         | `client/dist-webpack`         |

Both development servers and Vite preview proxy API requests to `http://127.0.0.1:8088`. Set `SENTRY_COLLECTOR_URL` before starting the command to use another collector. For a deployed dashboard, route `/api` to the collector and configure an SPA fallback to `index.html` for dashboard URLs. Keep source maps under `.sourcemaps` private and configure the collector to read the matching build. Protect dashboard access and the underlying telemetry endpoints.

## Development

- Add a default export in `src/pages/<route>/page.tsx`. The root page is `src/pages/page.tsx`. The bundler plugins and `pnpm --filter client gen:routes` regenerate `src/generated`.
- Use the schemas in `src/lib/log-types.ts` when adding report fields. Update the SDK, server fixtures and dashboard together when the protocol changes.
- Prefer Tailwind utilities. Test the navigation, filters, tabs, virtualized rows, detail panels and replay at phone widths. Keep wide content scrollable within its own region.
- Run `pnpm client:test` for the route generator and dashboard statistics. Run `pnpm --filter client check` and build both variants. Verify direct navigation to all five pages, refresh after a collector outage and switching between empty and populated files.
