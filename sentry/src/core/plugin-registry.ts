import type { SentryPlugin } from "../types/index.js";
import { sentryLogger } from "../utils/logger.js";

const plugins = new Set<SentryPlugin>();

export function registerPlugin(plugin: SentryPlugin): void {
  if (plugins.has(plugin)) return;
  plugins.add(plugin);
  try {
    plugin.init();
  } catch (error) {
    plugins.delete(plugin);
    destroyPlugin(plugin);
    throw error;
  }
}

function destroyPlugin(plugin: SentryPlugin): void {
  try {
    plugin.destroy?.();
  } catch (error) {
    sentryLogger.error("Plugin teardown failed", error);
  }
}

export function destroyPlugins(): void {
  const registered = [...plugins].reverse();
  plugins.clear();
  registered.forEach(destroyPlugin);
}
