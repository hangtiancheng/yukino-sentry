import { type ComponentPublicInstance, type Plugin } from "vue";
import { init, isInitialized, enablePlugin } from "./core/browser-lifecycle.js";
import type { InitOptions } from "./core/options-schema.js";
import { EventType } from "./types/index.js";
import { reportFrameworkError } from "./core/framework-error.js";

export const vuePlugin: Plugin = (app, options: InitOptions) => {
  init(options);
  if (!isInitialized()) return;
  const handler = app.config.errorHandler;
  const capture = (
    err: unknown,
    vueInstance: ComponentPublicInstance | null,
    info: string,
  ) => {
    reportFrameworkError({
      type: EventType.Vue,
      error: err,
      context: {
        component: vueInstance?.$options.name,
        info,
      },
    });
    handler?.(err, vueInstance, info);
  };
  enablePlugin({
    init() {
      app.config.errorHandler = capture;
    },
    destroy() {
      if (app.config.errorHandler === capture) {
        if (handler) app.config.errorHandler = handler;
        else delete app.config.errorHandler;
      }
    },
  });
};
