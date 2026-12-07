import { testPattern } from "./test-pattern.js";
import sentry from "./sentry.js";

function isExcludedApi(api: string) {
  for (const excludedApi of sentry.options.excludeAPIs) {
    if (typeof excludedApi === "string") {
      if (api === excludedApi) {
        return true;
      }
    } else {
      if (testPattern(excludedApi, api)) {
        return true;
      }
    }
  }
  return false;
}

export default isExcludedApi;
