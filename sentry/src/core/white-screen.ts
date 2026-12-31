import {
  MAX_WHITE_SCREEN_SAMPLE_COUNT,
  WHITE_SCREEN_SAMPLE_INTERVAL,
} from "../constants";

import {
  EventType,
  Status,
  type BaseDataWithEvent,
  type OnReportWhiteScreenData,
} from "../types";

import { sentry, getCssSelectors, getBaseData, sentryLogger } from "../utils";
import type { Cleanup } from "../utils/decorate-prop.js";

const SAMPLE_X_RATIOS = [0.1, 0.5, 0.9] as const;
const SAMPLE_Y_RATIOS = [0.1, 0.26, 0.42, 0.58, 0.74, 0.9] as const;
const SAMPLE_POINT_COUNT = SAMPLE_X_RATIOS.length * SAMPLE_Y_RATIOS.length;

let generation = 0;
let sampleTimer: ReturnType<typeof setInterval> | null = null;
let cancelPendingStart: Cleanup | null = null;

export function stopWhiteScreenCheck(): void {
  generation++;
  if (sampleTimer !== null) {
    clearInterval(sampleTimer);
    sampleTimer = null;
  }
  cancelPendingStart?.();
  cancelPendingStart = null;
}

export function startWhiteScreenCheck(onReport: OnReportWhiteScreenData): void {
  stopWhiteScreenCheck();
  if (typeof document.elementFromPoint !== "function") return;
  const current = generation;
  const { hasSkeleton, rootCssSelectors } = sentry.options;
  let sampleCount = 0;
  const initialSelectors = new Set<string>();
  const currentSelectors = new Set<string>();

  const isRoot = (elem: Element) => {
    const selectors = getCssSelectors(elem);
    const [idSelector, classSelector, elementSelector] = selectors;
    if (hasSkeleton) {
      const bucket = sampleCount === 1 ? initialSelectors : currentSelectors;
      selectors.forEach((selector) => bucket.add(selector));
    }
    return (
      rootCssSelectors.includes(idSelector) ||
      rootCssSelectors.includes(classSelector) ||
      rootCssSelectors.includes(elementSelector)
    );
  };

  const countEmptyPoints = (): number => {
    const { innerWidth, innerHeight } = globalThis;
    let emptyPoints = 0;
    for (const yRatio of SAMPLE_Y_RATIOS) {
      for (const xRatio of SAMPLE_X_RATIOS) {
        const elem = document.elementFromPoint(
          innerWidth * xRatio,
          innerHeight * yRatio,
        );
        if (!elem || isRoot(elem)) {
          emptyPoints++;
        }
      }
    }
    return emptyPoints;
  };

  const selectorsMatchBaseline = () =>
    Array.from(currentSelectors).sort().join(",") ===
    Array.from(initialSelectors).sort().join(",");

  const sample = () => {
    sampleCount++;
    currentSelectors.clear();
    const isWhiteScreen = countEmptyPoints() === SAMPLE_POINT_COUNT;

    if (hasSkeleton) {
      if (sampleCount === 1) return;
      if (!selectorsMatchBaseline()) {
        stopWhiteScreenCheck();
        return;
      }
    } else if (!isWhiteScreen) {
      stopWhiteScreenCheck();
      return;
    }

    if (sampleCount >= MAX_WHITE_SCREEN_SAMPLE_COUNT) {
      report();
    }
  };

  const report = () => {
    const whiteScreenData: BaseDataWithEvent = {
      ...getBaseData(),
      type: EventType.WhiteScreen,
      status: Status.Error,
      name: "WhiteScreen",
      message: `sample count ${sampleCount}`,
      extra: { sampleCount },
    };
    sentryLogger.error("White screen detected", whiteScreenData);
    stopWhiteScreenCheck();
    onReport(whiteScreenData);
  };

  const loopSample = () => {
    if (sampleTimer) {
      return;
    }
    sampleTimer = globalThis.setInterval(() => {
      if (typeof globalThis.requestIdleCallback === "function") {
        requestIdleCallback(
          (deadline) => {
            if (current !== generation) return;
            if (deadline.timeRemaining() > 0 || deadline.didTimeout) {
              sample();
            }
          },
          { timeout: WHITE_SCREEN_SAMPLE_INTERVAL },
        );
      } else {
        sample();
      }
    }, WHITE_SCREEN_SAMPLE_INTERVAL);
  };

  if (document.readyState === "complete") {
    loopSample();
    return;
  }
  globalThis.addEventListener("load", loopSample, { once: true });
  cancelPendingStart = () => {
    globalThis.removeEventListener("load", loopSample);
  };
}
