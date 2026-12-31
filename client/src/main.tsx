import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "./index.css";
import App from "./app.tsx";

import { enablePlugin, init } from "@yukino.js/sentry";
import {
  PerformancePlugin,
  ScreenRecordPlugin,
} from "@yukino.js/sentry/plugins";
import { exposurePlugin } from "./lib/exposure";
import { startErrorSeeder } from "./crash/seeder";

init({
  dsn: "/api/log",
  projectId: "dashboard-browser",
  enableHttpPerformance: true,
  excludeAPIs: [/^\/api\/logs\//],
});
enablePlugin(new PerformancePlugin(), exposurePlugin);

if (__SENTRY_DEMO__) {
  enablePlugin(new ScreenRecordPlugin());
  const stop = startErrorSeeder();
  window.addEventListener("pagehide", (event) => {
    if (!event.persisted) stop();
  });
}

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("#root element is missing in index.html");

createRoot(rootElement).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);
