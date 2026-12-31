import { EventType } from "../types";
import { decorateProp, getBaseData } from "../utils";
import type { Cleanup } from "../utils/decorate-prop.js";
import { pub } from "./bus.js";

function getCurrentRouteUrl(): string {
  return globalThis.location?.href ?? "";
}

export function pubHistory(): Cleanup {
  let latestHref = getCurrentRouteUrl();

  const popstateListener = () => {
    const from = latestHref;
    const to = getCurrentRouteUrl();
    if (from === to) {
      return;
    }
    latestHref = to;
    pub(EventType.History, {
      ...getBaseData(),
      type: EventType.History,
      from,
      to,
    });
  };
  globalThis.addEventListener("popstate", popstateListener);
  // Hash navigation changes the URL without calling either History method.
  const syncHref = () => {
    latestHref = getCurrentRouteUrl();
  };
  globalThis.addEventListener("hashchange", syncHref);

  const historyDecorator = (oldPropsVal: History["pushState"]) => {
    return function (
      this: History,
      data: unknown,
      unused: string,
      url?: string | URL | null,
    ) {
      const from = getCurrentRouteUrl();
      const result = oldPropsVal.call(this, data, unused, url);
      const to = getCurrentRouteUrl();
      if (from !== to) {
        latestHref = to;
        pub(EventType.History, {
          ...getBaseData(),
          type: EventType.History,
          from,
          to,
        });
      }
      return result;
    };
  };
  const cleanupPushState = decorateProp(
    globalThis.history,
    "pushState",
    historyDecorator,
  );
  const cleanupReplaceState = decorateProp(
    globalThis.history,
    "replaceState",
    historyDecorator,
  );
  return () => {
    globalThis.removeEventListener("popstate", popstateListener);
    globalThis.removeEventListener("hashchange", syncHref);
    cleanupReplaceState();
    cleanupPushState();
  };
}
