import { type PerformanceResourceTiming } from "../../types";
import { sanitizeUrl } from "../../utils/telemetry-url.js";
import { noop } from "../../utils";
import type { Cleanup } from "../../utils/decorate-prop.js";
import {
  createResourceTimingData,
  getResourceList,
  isSdkReportUrl,
} from "./resource-timing.js";
import { supportsPerformanceEntryType } from "./performance-observer-support.js";

type ResourceElement = HTMLImageElement | HTMLScriptElement | HTMLLinkElement;
type PerformanceReporter = (
  data: ReturnType<typeof createResourceTimingData>,
) => void;

const observedElementNames = new Set(["IMG", "SCRIPT", "LINK"]);

function createFallbackResourceTiming(
  url: string,
  initiatorType: string,
): PerformanceResourceTiming {
  const startTime =
    "performance" in globalThis
      ? Math.round(globalThis.performance.now())
      : Date.now();
  return {
    name: sanitizeUrl(url),
    initiatorType,
    startTime,
    responseEnd: startTime,
    duration: 0,
    transferSize: 0,
    encodedBodySize: 0,
    decodedBodySize: 0,
    fromCache: false,
  };
}

function getElementUrl(element: ResourceElement): string {
  if (element instanceof HTMLImageElement) {
    return element.currentSrc || element.src;
  }
  if (element instanceof HTMLScriptElement) {
    return element.src;
  }
  return element.href;
}

function isResourceElement(node: Node): node is ResourceElement {
  return node instanceof HTMLElement && observedElementNames.has(node.tagName);
}

function findLatestResource(url: string): PerformanceResourceTiming | null {
  return (
    getResourceList()
      .filter((entry) => entry.name === sanitizeUrl(url))
      .at(-1) ?? null
  );
}

export function observeResourceElementFallback(
  onReport: PerformanceReporter,
): Cleanup {
  if (
    supportsPerformanceEntryType("resource") ||
    !("MutationObserver" in globalThis) ||
    typeof globalThis.MutationObserver !== "function"
  ) {
    return noop;
  }

  const listeners = new Map<ResourceElement, EventListener>();
  const reportedUrls = new Set<string>();

  const reportElement = (element: ResourceElement): void => {
    const url = getElementUrl(element);
    if (!url || reportedUrls.has(url) || isSdkReportUrl(url)) {
      return;
    }
    if (reportedUrls.size >= 500) {
      const oldest = reportedUrls.keys().next().value;
      if (oldest !== undefined) reportedUrls.delete(oldest);
    }
    reportedUrls.add(url);
    const resource =
      findLatestResource(url) ??
      createFallbackResourceTiming(url, element.tagName.toLowerCase());
    onReport(createResourceTimingData(resource));
  };

  const removeListener = (
    element: ResourceElement,
    listener: EventListener,
  ): void => {
    element.removeEventListener("load", listener);
    element.removeEventListener("error", listener);
    listeners.delete(element);
  };

  const observeElement = (element: ResourceElement): void => {
    if (listeners.has(element)) return;
    if (listeners.size >= 500) {
      const oldest = listeners.entries().next().value;
      if (oldest) removeListener(...oldest);
    }
    const listener = () => {
      removeListener(element, listener);
      reportElement(element);
    };
    element.addEventListener("load", listener);
    element.addEventListener("error", listener);
    listeners.set(element, listener);
  };

  const observer = new globalThis.MutationObserver((mutationList) => {
    mutationList.forEach((mutation) => {
      mutation.addedNodes.forEach((node) => {
        if (isResourceElement(node)) {
          observeElement(node);
        }
      });
    });
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });

  return () => {
    observer.disconnect();
    listeners.forEach((listener, element) => removeListener(element, listener));
  };
}
