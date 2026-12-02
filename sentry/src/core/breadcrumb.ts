import type { BreadcrumbItem } from "../types";

import { BoundedList, sentry } from "../utils";

class Breadcrumb extends BoundedList<BreadcrumbItem> {
  override push(data: BreadcrumbItem): void {
    const { beforeBreadcrumb } = sentry.options;
    super.push(beforeBreadcrumb ? beforeBreadcrumb(data) : data);
  }
}

const breadcrumb = new Breadcrumb();

export default breadcrumb;
