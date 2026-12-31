import type { BreadcrumbItem } from "../types";

import { BoundedList, sentry } from "../utils";

class Breadcrumb extends BoundedList<BreadcrumbItem> {
  override push(data: BreadcrumbItem): void {
    try {
      const item = sentry.options.beforeBreadcrumb?.(data) ?? data;
      const { type, timestamp, status, userAction } = item;
      super.push({
        type,
        timestamp,
        status,
        userAction,
        name: item.name.slice(0, 256),
        message: item.message.slice(0, 512),
      });
    } catch {
      // Hooks must not interrupt application event handlers.
    }
  }
}

const breadcrumb = new Breadcrumb();

export default breadcrumb;
