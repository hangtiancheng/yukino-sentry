import { EventType, SentryPlugin, Status } from "../../types/index.js";
import reporter from "../../reporter/index.js";
import { getBaseData, sentryLogger } from "../../utils/index.js";
import { z } from "zod";

const exposureTargetSchema = z.object({
  target: z.custom<Element>(
    (value) => "Element" in globalThis && value instanceof globalThis.Element,
  ),
  threshold: z.number().min(0).max(1).optional(),
  params: z.record(z.string(), z.unknown()).optional(),
});

type ExposureTarget = z.infer<typeof exposureTargetSchema>;

interface ExposureState {
  readonly threshold: number;
  showTime?: number;
  readonly params: Readonly<Record<string, unknown>>;
}

class ExposurePlugin extends SentryPlugin {
  private ioMap = new Map<
    number,
    { observer: IntersectionObserver; count: number }
  >();
  private targetMap = new Map<Element, ExposureState>();

  init() {
    sentryLogger.info("Exposure plugin initialized");
  }

  private initObserver(threshold: number): IntersectionObserver {
    return new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const targetObj = this.targetMap.get(entry.target);
          if (!targetObj || targetObj.threshold !== threshold) return;

          if (entry.isIntersecting && entry.intersectionRatio >= threshold) {
            targetObj.showTime ??= entry.time;
          } else if (targetObj.showTime !== undefined) {
            this.sendEvent(
              targetObj,
              Math.max(0, Math.round(entry.time - targetObj.showTime)),
            );
            delete targetObj.showTime;
          }
        });
      },
      { threshold },
    );
  }

  private sendEvent(targetObj: ExposureState, duration: number): void {
    reporter.send({
      ...getBaseData(),
      type: EventType.Exposure,
      name: "Exposure",
      message: "Element Exposure",
      status: Status.OK,
      extra: {
        threshold: targetObj.threshold,
        duration,
        params: targetObj.params,
      },
    });
  }

  public observe(targets: ExposureTarget | readonly ExposureTarget[]): void {
    if (typeof IntersectionObserver !== "function") return;
    const inputList = Array.isArray(targets) ? targets : [targets];
    const list = inputList.map((item) => exposureTargetSchema.parse(item));
    list.forEach((item) => {
      if (this.targetMap.has(item.target)) return;
      const threshold = item.threshold ?? 0.5;
      const group = this.ioMap.get(threshold) ?? {
        observer: this.initObserver(threshold),
        count: 0,
      };
      group.observer.observe(item.target);
      group.count++;
      this.ioMap.set(threshold, group);
      this.targetMap.set(item.target, {
        threshold,
        params: item.params ?? {},
      });
    });
  }

  public unobserve(targets: Element | readonly Element[]): void {
    const inputList = Array.isArray(targets) ? targets : [targets];
    inputList.forEach((target) => this.unobserveOne(target));
  }

  private unobserveOne(target: Element): void {
    const targetObj = this.targetMap.get(target);
    if (!targetObj) return;

    const { threshold } = targetObj;
    const group = this.ioMap.get(threshold);
    group?.observer.unobserve(target);
    if (group && --group.count === 0) {
      group.observer.disconnect();
      this.ioMap.delete(threshold);
    }
    this.targetMap.delete(target);
  }

  public override destroy(): void {
    this.ioMap.forEach(({ observer }) => {
      observer.disconnect();
    });
    this.ioMap.clear();
    this.targetMap.clear();
  }
}

export default ExposurePlugin;
