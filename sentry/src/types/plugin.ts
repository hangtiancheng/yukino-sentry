import type { ReportPayload } from "./common.js";

export type WithSentry<T, S extends ReportPayload = ReportPayload> = T & {
  __sentry__: S;
};

export abstract class SentryPlugin {
  abstract init(): void;
  destroy?(): void;
}
