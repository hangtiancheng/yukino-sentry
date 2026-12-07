import { initIdentity } from "./browser-identity.js";
import { createSdkLifecycle } from "./sdk-lifecycle.js";
import type { InitOptions } from "./options-schema.js";
import { isBrowserRuntime } from "../utils/runtime.js";
import { collectDeviceInfo } from "./browser-device.js";
import sentry from "../utils/sentry.js";
import setup from "./setup.js";

const lifecycle = createSdkLifecycle({
  setup: () => {
    sentry.setDeviceCollector(collectDeviceInfo);
    const cleanup = setup();
    const controller = new AbortController();
    void initIdentity(controller.signal);
    return () => {
      controller.abort();
      cleanup();
      sentry.setDeviceCollector(undefined);
    };
  },
});

export function init(options: InitOptions): void {
  if (isBrowserRuntime()) lifecycle.init(options);
}

export const { destroy, isInitialized, enablePlugin } = lifecycle;
