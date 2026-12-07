import { UAParser } from "ua-parser-js";

import type { DeviceInfo } from "../types";
import { UNKNOWN } from "../constants";

function getLanguage(): string {
  return "navigator" in globalThis
    ? globalThis.navigator.language || UNKNOWN
    : UNKNOWN;
}

function getScreenResolution(): string {
  if (!("screen" in globalThis)) {
    return UNKNOWN;
  }
  return `${globalThis.screen.width}x${globalThis.screen.height}`;
}

export function collectDeviceInfo(): DeviceInfo {
  const res = new UAParser().getResult();
  return {
    browserName: res.browser.name ?? UNKNOWN,
    browserVersion: res.browser.version ?? UNKNOWN,
    osName: res.os.name ?? UNKNOWN,
    osVersion: res.os.version ?? UNKNOWN,
    userAgent: res.ua,
    deviceModel: res.device.model ?? UNKNOWN,
    deviceType: res.device.type ?? UNKNOWN,
    language: getLanguage(),
    screenResolution: getScreenResolution(),
  };
}
