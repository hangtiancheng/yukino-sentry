import {
  EventType,
  type DataReporter,
  type ScreenRecordData,
} from "../../types";

import { getBaseData, noop, sentry, sentryLogger } from "../../utils";
import type { Cleanup } from "../../utils/decorate-prop.js";
import { MAX_REPORT_BYTES } from "../../protocol.js";
import { onScreenRecord } from "../../reporter/screen-record-trigger.js";

let pakoInstance: typeof import("pako") | null = null;
const MAX_WINDOW_LENGTH = 1024 * 1024;
const MAX_EVENTS = 1000;
const MAX_ENCODED_LENGTH = MAX_REPORT_BYTES - 8192;

interface RecordEvent {
  timestamp: number;
  type: number;
  json: string;
}

type RrwebRecordOptions = NonNullable<
  Parameters<typeof import("@rrweb/record").record>[0]
>;

/** Privacy controls supported by the installed rrweb recorder. */
export type ScreenRecordPrivacyOptions = Pick<
  RrwebRecordOptions,
  | "blockClass"
  | "blockSelector"
  | "ignoreClass"
  | "ignoreSelector"
  | "maskAllInputs"
  | "maskInputOptions"
  | "maskInputFn"
  | "maskTextClass"
  | "maskTextSelector"
  | "maskTextFn"
  | "recordCanvas"
  | "inlineImages"
>;

function bytesToBase64(bytes: Uint8Array): string {
  const CHUNK_SIZE = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK_SIZE));
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export async function recorder(
  reporter: DataReporter,
  recordOptions: ScreenRecordPrivacyOptions = {},
  signal?: AbortSignal,
): Promise<Cleanup> {
  sentryLogger.info("Initializing web recorder...");
  try {
    const [{ record }, pako] = await Promise.all([
      import("@rrweb/record"),
      import("pako"),
    ]);

    if (signal?.aborted) return noop;
    pakoInstance = pako.default;
    const recordWindow: RecordEvent[] = [];
    let windowLength = 0;
    let lastRecorded: RecordEvent | undefined;
    let active = true;

    function discardWindow(): void {
      recordWindow.length = 0;
      windowLength = 0;
    }

    function appendEvent(event: RecordEvent): void {
      if (event.type === 2) {
        const minTimestamp =
          event.timestamp - sentry.options.screenRecordDurationMs;
        const checkout = recordWindow.findLastIndex(
          (item) => item.type === 2 && item.timestamp <= minTimestamp,
        );
        const first =
          checkout > 0 && recordWindow[checkout - 1]?.type === 4
            ? checkout - 1
            : checkout;
        if (first > 0) {
          for (const removed of recordWindow.splice(0, first))
            windowLength -= removed.json.length;
        }
      }
      if (
        windowLength + event.json.length > MAX_WINDOW_LENGTH ||
        recordWindow.length >= MAX_EVENTS
      )
        discardWindow();
      if (event.json.length > MAX_WINDOW_LENGTH) return;
      recordWindow.push(event);
      windowLength += event.json.length;
    }

    const stopRecord = record({
      maskAllInputs: true,
      maskTextSelector: "*",
      recordCanvas: false,
      inlineImages: false,
      ...recordOptions,
      emit(e) {
        if (signal?.aborted || !Number.isFinite(e.timestamp)) return;
        try {
          const json = JSON.stringify(e);
          appendEvent({ timestamp: e.timestamp, type: e.type, json });
        } catch {
          // Recording must not interfere with the application.
        }
      },
      checkoutEveryNms: sentry.options.screenRecordDurationMs,
    });
    const unsubscribe = onScreenRecord(({ id, traceId, url }) => {
      const last = recordWindow.at(-1);
      if (!last || last === lastRecorded) return;
      const checkout = recordWindow.findIndex((item) => item.type === 2);
      if (checkout < 0) return;
      const first =
        checkout > 0 && recordWindow[checkout - 1]?.type === 4
          ? checkout - 1
          : checkout;
      const frames = recordWindow.slice(first);
      lastRecorded = last;
      queueMicrotask(() => {
        if (!active || signal?.aborted) return;
        try {
          const event = zip(
            "[" + frames.map((item) => item.json).join(",") + "]",
          );
          if (event.length > MAX_ENCODED_LENGTH) return;
          const screenRecordData: ScreenRecordData = {
            ...getBaseData(),
            name: "ScreenRecord",
            type: EventType.ScreenRecord,
            traceId,
            pageUrl: url,
            event,
            eventCount: frames.length,
            triggerEventId: id,
          };
          void reporter.send(screenRecordData);
        } catch {
          // Recording must not interfere with the application.
        }
      });
    });
    return () => {
      active = false;
      unsubscribe();
      stopRecord?.();
    };
  } catch (err) {
    sentryLogger.error("Failed to load web recorder", err);
    return noop;
  }
}

function zip(json: string): string {
  if (!pakoInstance) return "";
  const gzippedArr = pakoInstance.gzip(json);
  return bytesToBase64(gzippedArr);
}

export async function unzipScreenRecord(data: string): Promise<unknown> {
  if (!data) {
    return null;
  }
  if (data.length > MAX_ENCODED_LENGTH)
    throw new RangeError("Screen recording exceeds the encoded size limit");
  const pako = pakoInstance ?? (await import("pako")).default;
  const inflate = new pako.Inflate();
  const decoder = new TextDecoder();
  let bytes = 0;
  let complete = false;
  const chunks: string[] = [];
  const onEnd = inflate.onEnd.bind(inflate);
  inflate.onEnd = (status) => {
    complete = status === 0;
    onEnd(status);
  };
  inflate.onData = (chunk) => {
    bytes += chunk.byteLength;
    if (bytes > 4 * MAX_WINDOW_LENGTH)
      throw new RangeError("Screen recording exceeds the decoded size limit");
    chunks.push(decoder.decode(chunk, { stream: true }));
  };
  if (!inflate.push(base64ToBytes(data), true) || !complete || inflate.err)
    throw new Error(inflate.msg || "Invalid screen recording");
  chunks.push(decoder.decode());
  return JSON.parse(chunks.join(""));
}
