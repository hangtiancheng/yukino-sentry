import type { ReportPayloadAll } from "./common.js";

import type { EventType } from "./enums.js";
import type { Cleanup } from "../utils/decorate-prop.js";

export type EventHandler<T extends ReportPayloadAll = ReportPayloadAll> = {
  handle(data: T): void;
}["handle"];

export type Pub = (type: EventType, param: ReportPayloadAll) => void;

export type Sub = <T extends ReportPayloadAll>(
  type: EventType,
  handler: EventHandler<T>,
) => Cleanup;
