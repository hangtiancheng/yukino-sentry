import { readFileSync } from "node:fs";
import type { Plugin } from "vite";
import {
  continueTrace,
  destroy,
  flush,
  init,
  traceCustomEvent,
  traceError,
} from "@yukino.js/sentry/node";

const PROBE_PATH = "/__sentry-demo/node";

const probes = [
  () => {
    throw new TypeError("Node demo: invalid job payload");
  },
  () => {
    JSON.parse("{ incomplete job payload");
  },
  () => {
    throw new RangeError(
      "Node demo: worker operation exceeded its retry budget",
    );
  },
  () => {
    readFileSync(new URL("./__sentry_demo_missing__.json", import.meta.url));
  },
];

export default function nodeProbe(collectorUrl: string): Plugin {
  let cleanup: (() => void) | undefined;
  return {
    name: "yukino-sentry-node-probe",
    apply: "serve",
    closeBundle() {
      cleanup?.();
      cleanup = undefined;
    },
    configureServer(server) {
      let active = true;
      let timer: ReturnType<typeof setTimeout> | undefined;

      init({
        dsn: new URL("/api/log", collectorUrl).href,
        projectId: "vite-node",
        enableError: false,
        enableUnhandledRejection: false,
        enableHttpPerformance: true,
      });

      function reportProbe(traceparent?: string | string[]) {
        return continueTrace(traceparent, async () => {
          traceCustomEvent({
            name: "node.demo.probe",
            message: "Node.js probe started",
          });
          try {
            probes[Math.floor(Math.random() * probes.length)]?.();
          } catch (error) {
            traceError(error);
          }
          await flush();
        });
      }

      function schedule(delay: number) {
        timer = setTimeout(async () => {
          if (!active) return;
          try {
            await reportProbe();
          } finally {
            if (active) schedule(18_000 + Math.random() * 24_000);
          }
        }, delay);
        timer.unref();
      }

      server.httpServer?.once("listening", () =>
        schedule(4500 + Math.random() * 3500),
      );
      cleanup = () => {
        active = false;
        clearTimeout(timer);
        destroy();
      };

      let lastManualProbe = 0;
      server.middlewares.use((request, response, next) => {
        if (request.url !== PROBE_PATH) return next();
        if (request.method !== "POST") {
          response.statusCode = 405;
          response.setHeader("Allow", "POST");
          response.end();
          return;
        }
        if (
          request.headers.origin &&
          request.headers.origin !== `http://${request.headers.host}` &&
          request.headers.origin !== `https://${request.headers.host}`
        ) {
          response.statusCode = 403;
          response.end();
          return;
        }
        if (Date.now() - lastManualProbe < 1000) {
          response.statusCode = 429;
          response.end();
          return;
        }
        lastManualProbe = Date.now();
        void reportProbe(request.headers.traceparent).then(
          () => {
            response.statusCode = 202;
            response.end();
          },
          () => {
            response.statusCode = 503;
            response.end();
          },
        );
      });
    },
  };
}
