import { flush, traceCustomEvent, traceError } from "@yukino.js/sentry";

const probes = [
  () =>
    queueMicrotask(() => {
      throw new TypeError("Browser demo: invalid checkout state");
    }),
  () => {
    void Promise.reject(new Error("Browser demo: checkout request rejected"));
  },
  () => {
    void fetch("/api/__sentry_demo_missing__").catch(() => undefined);
  },
  () => {
    const image = new Image();
    image.hidden = true;
    image.addEventListener("error", () => image.remove(), { once: true });
    document.body.append(image);
    image.src = "/static/__sentry_demo_missing__.png";
  },
  () => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", "/api/__sentry_demo_missing_xhr__");
    xhr.send();
  },
];

export function runBrowserProbe(): void {
  traceCustomEvent({
    name: "browser.demo.probe",
    message: "Browser probe started",
  });
  probes[Math.floor(Math.random() * probes.length)]?.();
}

export async function reportBrowserProbe(): Promise<void> {
  traceError(new Error("Browser demo: manual monitoring check"));
  await flush();
}

export function startErrorSeeder(): () => void {
  let timer: ReturnType<typeof setTimeout>;
  function schedule(delay: number) {
    timer = setTimeout(() => {
      schedule(18_000 + Math.random() * 24_000);
      if (document.visibilityState === "visible") runBrowserProbe();
    }, delay);
  }
  schedule(3500 + Math.random() * 3000);
  return () => clearTimeout(timer);
}
