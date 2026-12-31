import assert from "node:assert/strict";
import test from "node:test";
import { reportEventSchema } from "../src/lib/log-types.ts";
import {
  buildTimeline,
  countByCategory,
  isPageViewEvent,
  latestVitals,
} from "../src/lib/stats.ts";

test("timeline, category totals and headline agree on visits and dwell", () => {
  const timestamp = Date.now();
  const events = [
    { name: "PageLoad", pageViewKind: "visit" },
    { name: "PageDwell", pageViewKind: "dwell" },
    { name: "PageDwell", pageViewKind: "visit" },
  ].map((fields) =>
    reportEventSchema.parse({ type: "PV", timestamp, ...fields }),
  );
  assert.equal(events.filter(isPageViewEvent).length, 2);
  const [bucket] = buildTimeline(events);
  assert.equal(bucket.pv, 2);
  assert.equal(bucket.behavior, 1);
  assert.deepEqual(
    countByCategory(events).map(({ key, count }) => [key, count]),
    [
      ["pv", 2],
      ["behavior", 1],
    ],
  );
});

test("vitals use the latest valid reading even when results arrive out of order", () => {
  const metric = (timestamp: number, value: number | string) =>
    reportEventSchema.parse({
      type: "Performance",
      name: "CLS",
      payload: { value },
      timestamp,
    });
  assert.deepEqual(
    latestVitals([metric(10, 0), metric(5, 0.4), metric(15, "bad")]).map(
      (vital) => vital.value,
    ),
    [0],
  );
});
