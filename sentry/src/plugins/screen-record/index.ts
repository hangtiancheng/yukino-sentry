import { EventType, SentryPlugin } from "../../types";

import { sentry } from "../../utils";
import type { Cleanup } from "../../utils/decorate-prop.js";

import reporter from "../../reporter";

import { optionsSchema } from "../../core/options-schema.js";

import { recorder, type ScreenRecordPrivacyOptions } from "./recorder.js";

export type { ScreenRecordPrivacyOptions } from "./recorder.js";

export interface ScreenRecordPluginOptions {
  durationMs?: number;
  eventTypes?: EventType[];
  /** rrweb privacy options; overrides the plugin's conservative defaults. */
  recordOptions?: ScreenRecordPrivacyOptions;
}

class ScreenRecordPlugin extends SentryPlugin {
  private readonly durationMs: number | undefined;
  private readonly eventTypes: EventType[] | undefined;
  private readonly recordOptions: ScreenRecordPrivacyOptions;
  private cleanup: Cleanup | null = null;
  private controller: AbortController | undefined;

  constructor(options: ScreenRecordPluginOptions = {}) {
    super();
    this.recordOptions = { ...options.recordOptions };
    this.durationMs = optionsSchema.shape.screenRecordDurationMs
      .optional()
      .parse(options.durationMs);
    this.eventTypes = optionsSchema.shape.screenRecordEventTypes
      .optional()
      .parse(options.eventTypes);
  }

  init() {
    sentry.setOptions({
      screenRecordEventTypes:
        this.eventTypes ?? sentry.options.screenRecordEventTypes,
      screenRecordDurationMs:
        this.durationMs ?? sentry.options.screenRecordDurationMs,
    });
    const controller = new AbortController();
    this.controller = controller;
    void recorder(reporter, this.recordOptions, controller.signal).then(
      (cleanup) => {
        if (controller.signal.aborted) cleanup();
        else this.cleanup = cleanup;
      },
    );
  }

  override destroy(): void {
    this.controller?.abort();
    this.cleanup?.();
    this.cleanup = null;
  }
}

export default ScreenRecordPlugin;
export { unzipScreenRecord } from "./recorder.js";
