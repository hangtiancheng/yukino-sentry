# client

The Yukino Sentry **dashboard** — a React 19 + Vite single-page app that visualizes
the data reported by the [`@yukino.js/sentry`](../sentry) SDK: errors, network
requests, performance metrics, user behavior with screen-record replay, and the collector connection.

Built on Tailwind CSS 4 and `@base-ui/react` + `shadcn`-style components.

## Features

- **Overview** — source filters, ingest activity, telemetry categories, and recent Browser and Node.js events.
- **Themes** — blue and cyan colors in light and dark mode. The selected theme persists across reloads.
- **Errors** — browsable error list; source maps are resolved server-side to the
  original offending lines.
- **Network** — request logs with status and timing, rendered in a virtualized table
  (`@tanstack/react-virtual`).
- **Performance** — Web Vitals (LCP, CLS, FID/INP) and resource/long-task timings,
  charted with Recharts.
- **Behavior** — session recordings from the `ScreenRecordPlugin`, replayed via
  `@rrweb/replay`.
- **Refresh** — automatically polls the collector using conditional requests. The toolbar controls the source, log file, and refresh interval.

## Getting started

This package is a workspace member of the repo root. Run from the repository root:

```sh
pnpm install
pnpm build
pnpm server:dev
# In a separate terminal
pnpm client:dev
```

| Command                       | Description               |
| ----------------------------- | ------------------------- |
| `pnpm client:build`           | Build with Vite           |
| `pnpm client:build:webpack`   | Build with webpack        |
| `pnpm client:preview`         | Preview the Vite build    |
| `pnpm client:preview:webpack` | Preview the webpack build |

Vite development mode periodically generates errors in the browser and in its Node.js process. The overview also offers manual probes. Both SDKs write to the same collector. Set `SENTRY_COLLECTOR_URL` in the Vite process to override the default `http://localhost:8088` origin. The Vite preview and production build omit the probes.

## Layout

```
client/
├── src/
│   ├── pages/          # behavior / errors / network / performance / overview
│   ├── components/     # stat cards, virtual table, log controls, screen-record card
│   ├── lib/            # typed API client + shared helpers
│   └── generated/      # generated shadcn/ui components
├── plugins/            # Vite/webpack plugin integration
└── vite.config.ts / webpack.config.mjs
```
