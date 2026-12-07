import { DEFAULT_OPTIONS } from "../constants/index.js";
import type { SentryPlugin } from "../types/index.js";
import { sentry, sentryLogger } from "../utils/index.js";
import type { Cleanup } from "../utils/decorate-prop.js";
import { clearErrorDedup } from "./error-dedup.js";
import breadcrumb from "./breadcrumb.js";
import { optionsSchema, type InitOptions } from "./options-schema.js";
import { destroyPlugins, registerPlugin } from "./plugin-registry.js";
import { destroyBatchErrorManager } from "./handle-code-error.js";
import { resetReporter } from "../reporter/index.js";

export interface SdkLifecycleHooks {
  setup: () => Cleanup;
}

export interface SdkLifecycle {
  init: (options: InitOptions) => void;
  destroy: () => void;
  isInitialized: () => boolean;
  enablePlugin: (...plugins: SentryPlugin[]) => void;
}

export function createSdkLifecycle(hooks: SdkLifecycleHooks): SdkLifecycle {
  let cleanupSetup: Cleanup | null = null;

  function isInitialized(): boolean {
    return cleanupSetup !== null;
  }

  function destroy(): void {
    destroyPlugins();
    cleanupSetup?.();
    cleanupSetup = null;
    destroyBatchErrorManager();
    resetReporter();
    sentry.setOptions({ dsn: "", disabled: true });
    breadcrumb.clear();
    clearErrorDedup();
    sentry.shouldScreenRecord = false;
  }

  function init(options: InitOptions): void {
    if (isInitialized()) {
      sentryLogger.info("SDK already initialized");
      return;
    }
    const provided = Object.fromEntries(
      Object.entries(options).filter(([, value]) => value !== undefined),
    );
    const parsedOptions = optionsSchema.parse({
      ...DEFAULT_OPTIONS,
      ...provided,
    });
    sentry.setOptions({
      ...parsedOptions,
      beforeSend: parsedOptions.beforeSend,
      beforeSendBatch: parsedOptions.beforeSendBatch,
      afterSend: parsedOptions.afterSend,
      beforeBreadcrumb: parsedOptions.beforeBreadcrumb,
      tracePropagationTargets: parsedOptions.tracePropagationTargets,
    });
    const { dsn } = sentry.options;
    if (sentry.options.disabled) {
      sentryLogger.info("SDK disabled by options");
      return;
    }
    if (dsn === "") {
      sentryLogger.error("Initialization failed: DSN is empty");
      return;
    }
    sentryLogger.info("SDK initialized", {
      options: sentry.options,
    });
    breadcrumb.capacity = sentry.options.maxBreadcrumbs;
    cleanupSetup = hooks.setup();
  }

  function enablePlugin(...plugins: SentryPlugin[]): void {
    for (const plugin of plugins) {
      plugin.init();
      registerPlugin(plugin);
    }
  }

  return { init, destroy, isInitialized, enablePlugin };
}
