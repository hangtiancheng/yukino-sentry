import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { MAX_REPORT_BYTES } from "@yukino.js/sentry/protocol";
import yaml from "yaml";
import { z } from "zod";

const directory = z.string().trim().min(1);
const schema = z.strictObject({
  server: z
    .strictObject({
      host: z.string().trim().min(1).default("127.0.0.1"),
      port: z.int().min(1).max(65535).default(8088),
      body_limit: z
        .int()
        .positive()
        .max(MAX_REPORT_BYTES)
        .default(MAX_REPORT_BYTES),
      allowed_origins: z
        .array(
          z.union([
            z.literal("*"),
            z
              .url({ protocol: /^https?$/ })
              .refine(
                (value) => new URL(value).origin === value,
                "Expected an origin without a path",
              ),
          ]),
        )
        .default([]),
    })
    .prefault({}),
  log: z
    .strictObject({
      dir: directory.default("./logs"),
      max_size: z
        .int()
        .positive()
        .default(100 * 1024 * 1024),
      file_prefix: z
        .string()
        .regex(/^[\w-][\w.-]{0,99}$/)
        .default("sentry"),
      rotate_daily: z.boolean().default(true),
    })
    .prefault({}),
  sourcemap: z
    .strictObject({
      enabled: z.boolean().default(false),
      dir: directory.default("../client/dist/.sourcemaps"),
    })
    .prefault({}),
});

export type Config = z.infer<typeof schema>;
export type SourcemapConfig = Config["sourcemap"];

export class ConfigManager {
  private config = schema.parse({});

  load(configPath: string): void {
    const config = schema.parse(
      yaml.parse(readFileSync(configPath, "utf8")) ?? {},
    );
    const base = dirname(configPath);
    config.log.dir = resolve(base, config.log.dir);
    config.sourcemap.dir = resolve(base, config.sourcemap.dir);
    this.config = config;
  }

  getConfig(): Config {
    return this.config;
  }
}

export const cfg = new ConfigManager();
