import {
  constants,
  createWriteStream,
  lstatSync,
  mkdirSync,
  openSync,
  type WriteStream,
} from "node:fs";
import { finished } from "node:stream/promises";
import { join } from "node:path";
import pino from "pino";
import { cfg } from "./config.js";

function ensureDir(dir: string) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!lstatSync(dir).isDirectory())
    throw new Error(`Invalid log directory: ${dir}`);
}

class Logger {
  private infoLogger: pino.Logger | null = null;
  private errorLogger: pino.Logger | null = null;
  private systemFile?: WriteStream;
  private logFile?: WriteStream;
  private currentDay = "";
  private currentSize = 0;
  private rotation = 0;
  private currentSdkLogName: string | null = null;

  init(): void {
    if (this.systemFile) throw new Error("Logger already initialized");
    const { dir } = cfg.getConfig().log;
    ensureDir(dir);
    const now = new Date();
    const month = join(dir, now.toISOString().slice(0, 7));
    ensureDir(month);
    const path = join(month, "system.jsonl");
    const fd = openSync(
      path,
      constants.O_APPEND |
        constants.O_CREAT |
        constants.O_WRONLY |
        constants.O_NOFOLLOW,
      0o600,
    );
    const stream = createWriteStream(path, { fd });
    stream.on("error", (error) =>
      console.error("System log stream failed", error),
    );
    this.systemFile = stream;
    const systemLogger = (level: string, output: NodeJS.WriteStream) =>
      pino(
        {
          level,
          formatters: { level: (label) => ({ level: label }) },
          timestamp: pino.stdTimeFunctions.isoTime,
        },
        pino.multistream([{ stream: output }, { stream }]),
      );
    this.infoLogger = systemLogger("info", process.stdout);
    this.errorLogger = systemLogger("error", process.stderr);
    this.openSdkLogFile(now);
  }

  private openSdkLogFile(now: Date): void {
    const { dir, file_prefix } = cfg.getConfig().log;
    const day = now.toISOString().slice(0, 10);
    const month = day.slice(0, 7);
    const monthDir = join(dir, month);
    ensureDir(monthDir);
    const timestamp = now.toISOString().replace(/\D/g, "").slice(0, 14);
    // Reserve the name before publishing it to readers, even on a rapid restart.
    let filename: string;
    let fd: number;
    for (;;) {
      filename = `${file_prefix}_${timestamp}_${this.rotation++}.jsonl`;
      try {
        fd = openSync(join(monthDir, filename), "wx", 0o600);
        break;
      } catch (error) {
        if (!(
          error instanceof Error &&
          "code" in error &&
          error.code === "EEXIST"
        ))
          throw error;
      }
    }
    const stream = createWriteStream(join(monthDir, filename), { fd });
    stream.on("error", (error) => {
      if (this.logFile === stream) this.logFile = undefined;
      this.errorLogger?.error({ err: error }, "SDK log stream failed");
    });
    this.logFile?.end();
    this.logFile = stream;
    this.currentDay = day;
    this.currentSize = 0;
    this.currentSdkLogName = `${month}/${filename}`;
    this.infoLogger?.info(`SDK log file opened: ${this.currentSdkLogName}`);
  }

  async writeSdkLog(data: string): Promise<void> {
    if (!this.systemFile) throw new Error("Logger is not running");
    const content = data + "\n";
    const bytes = Buffer.byteLength(content);
    const { rotate_daily, max_size } = cfg.getConfig().log;
    const now = new Date();
    const prefix = now.toISOString().slice(0, rotate_daily ? 10 : 7);
    if (
      !this.logFile ||
      this.logFile.destroyed ||
      !this.currentDay.startsWith(prefix) ||
      (this.currentSize > 0 && this.currentSize + bytes > max_size)
    )
      this.openSdkLogFile(now);
    const stream = this.logFile;
    if (!stream) throw new Error("SDK log stream is unavailable");
    this.currentSize += bytes;
    await new Promise<void>((resolve, reject) => {
      stream.write(content, (error) => (error ? reject(error) : resolve()));
    });
  }

  getInfoLogger() {
    return this.infoLogger;
  }
  getErrorLogger() {
    return this.errorLogger;
  }
  getCurrentSdkLogName() {
    return this.currentSdkLogName;
  }

  async close(): Promise<void> {
    const files = [this.logFile, this.systemFile];
    this.systemFile = this.logFile = undefined;
    this.infoLogger = this.errorLogger = null;
    this.currentSdkLogName = null;
    await Promise.all(
      files.map(async (file) => {
        if (file && !file.destroyed) await finished(file.end());
      }),
    );
  }
}

export const logger = new Logger();
