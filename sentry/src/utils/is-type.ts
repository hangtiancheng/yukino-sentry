import { z } from "zod";
import type { ExtendedErrorEvent } from "../types";

function isHTMLElement(node: Node): node is HTMLElement {
  return node.nodeType === Node.ELEMENT_NODE;
}

function isError(err: unknown): err is Error {
  return err instanceof Error;
}

function isErrorEvent(err: unknown): err is ErrorEvent {
  return typeof ErrorEvent !== "undefined" && err instanceof ErrorEvent;
}

const resourceTargetSchema = z.union([
  z.looseObject({ localName: z.string(), src: z.string().min(1) }),
  z.looseObject({ localName: z.string(), href: z.string().min(1) }),
]);

function isIExtendedErrorEvent(err: unknown): err is ExtendedErrorEvent {
  return (
    typeof Event !== "undefined" &&
    err instanceof Event &&
    err.type === "error" &&
    resourceTargetSchema.safeParse(err.target).success
  );
}

export { isHTMLElement, isError, isErrorEvent, isIExtendedErrorEvent };
