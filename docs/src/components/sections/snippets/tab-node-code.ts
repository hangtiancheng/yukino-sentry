import { flush, init, traceError } from "@yukino.js/sentry/node";

init({
  dsn: "http://127.0.0.1:8088/api/log",
  projectId: "worker",
});

traceError(new Error("Example worker failure"));
await flush();
