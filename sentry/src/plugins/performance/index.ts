import { EventType, SentryPlugin, type PerformanceData } from "../../types";

import reporter from "../../reporter";

import { getBaseData, noop } from "../../utils";
import type { Cleanup } from "../../utils/decorate-prop.js";

import { getNavigationTimingData } from "./navigation-timing.js";
import { getWebVitals } from "./perf.js";
import { supportsPerformanceEntryType } from "./performance-observer-support.js";
import { observeResourceElementFallback } from "./resource-element-fallback.js";
import { observeResourceTimings } from "./resource-timing.js";

class PerformancePlugin extends SentryPlugin {
  private cleanups: Cleanup[] = [];
  private generation = 0;

  init(): void {
    const generation = ++this.generation;
    this.cleanups.push(this.startWebVitals(generation));
    this.cleanups.push(this.observeLongTasks());
    this.cleanups.push(observeResourceTimings((data) => this.report(data)));
    this.cleanups.push(
      observeResourceElementFallback((data) => this.report(data)),
    );
    this.cleanups.push(
      this.onPageReady(() => {
        if (generation === this.generation) this.reportPageLoadTimings();
      }),
    );
    void this.reportMemory(generation).catch(noop);
  }

  destroy(): void {
    this.generation++;
    this.cleanups.reverse().forEach((cleanup) => {
      cleanup();
    });
    this.cleanups = [];
  }

  private report(data: PerformanceData): void {
    reporter.send(data);
  }

  private startWebVitals(generation: number): Cleanup {
    try {
      return getWebVitals((data: PerformanceData) => {
        if (generation === this.generation) this.report(data);
      });
    } catch {
      return noop;
    }
  }

  private observeLongTasks(): Cleanup {
    if (!supportsPerformanceEntryType("longtask")) {
      return noop;
    }
    const observer = new globalThis.PerformanceObserver((entryList) => {
      const longTaskData: PerformanceData = {
        ...getBaseData(),
        name: "LongTask",
        type: EventType.Performance,
        longTasks: entryList
          .getEntries()
          .slice(0, 50)
          .map((entry) => ({
            name: entry.name,
            entryType: entry.entryType,
            startTime: Math.round(entry.startTime),
            duration: Math.round(entry.duration),
          })),
      };
      this.report(longTaskData);
    });
    observer.observe({ entryTypes: ["longtask"] });
    return () => {
      observer.disconnect();
    };
  }

  private onPageReady(callback: () => void): Cleanup {
    if (document.readyState === "complete") {
      queueMicrotask(callback);
      return noop;
    }
    const listener = () => {
      callback();
    };
    globalThis.addEventListener("load", listener, { once: true });
    return () => {
      globalThis.removeEventListener("load", listener);
    };
  }

  private reportPageLoadTimings(): void {
    const navigationTimingData = getNavigationTimingData();
    if (navigationTimingData) {
      this.report(navigationTimingData);
    }
  }

  private async reportMemory(generation: number): Promise<void> {
    if (
      "performance" in globalThis &&
      "measureUserAgentSpecificMemory" in globalThis.performance &&
      typeof globalThis.performance.measureUserAgentSpecificMemory ===
        "function"
    ) {
      const memoryData: PerformanceData = {
        ...getBaseData(),
        name: "Memory",
        type: EventType.Performance,
        message: "performance.measureUserAgentSpecificMemory",
        memory: await globalThis.performance.measureUserAgentSpecificMemory(),
      };
      if (generation === this.generation) this.report(memoryData);
    }
  }
}

export default PerformancePlugin;
