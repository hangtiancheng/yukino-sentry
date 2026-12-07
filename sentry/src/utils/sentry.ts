import type {
  DeviceInfo,
  Options,
  RuntimeInfo,
  Sentry as SentryState,
} from "../types";

import { DEFAULT_OPTIONS } from "../constants";

declare global {
  var __sentry__: SentryState | undefined;
}

class Sentry implements SentryState {
  options: Options = { ...DEFAULT_OPTIONS };

  shouldScreenRecord = false;

  #deviceInfo: DeviceInfo | null = null;

  runtime?: RuntimeInfo;
  private collectDeviceInfo: (() => DeviceInfo) | undefined;

  setDeviceCollector(collect: (() => DeviceInfo) | undefined): void {
    this.collectDeviceInfo = collect;
    this.#deviceInfo = null;
  }

  get deviceInfo(): DeviceInfo | undefined {
    this.#deviceInfo ??= this.collectDeviceInfo?.() ?? null;
    return this.#deviceInfo ?? undefined;
  }

  setOptions(newOptions: Partial<Options>) {
    this.options = {
      ...this.options,
      ...newOptions,
    };
  }
}

const sentry = new Sentry();
globalThis.__sentry__ = sentry;

export default sentry;
