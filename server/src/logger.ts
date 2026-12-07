import {
  accessSync,
  createWriteStream,
  mkdirSync,
  statSync,
  type WriteStream,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import pino from "pino";
import { cfg } from "./config.js";

function ensureDir(dirpath: string) {
  mkdirSync(dirpath, { recursive: true });
  const gitignorePath = join(dirpath, ".gitignore");
  try {
    accessSync(gitignorePath);
  } catch {
    writeFileSync(gitignorePath, "*", "utf-8");
  }
}

class Logger {
  private infoLogger: pino.Logger | null = null;
  private errorLogger: pino.Logger | null = null;
  private logFile: WriteStream | null = null;
  private currentMonth = "";
  private currentDay = "";
  private currentSize = 0;
  private rotation = 0;
  private currentSdkLogName: string | null = null;

  public init(): void {
    const logConfig = cfg.getConfig().log;
    ensureDir(logConfig.dir);

    const now = new Date();
    this.currentMonth = now.toISOString().slice(0, 7);
    this.currentDay = now.toISOString().slice(0, 10);

    const monthDir = join(logConfig.dir, this.currentMonth);
    ensureDir(monthDir);

    const systemLogPath = join(monthDir, "system.jsonl");
    const fileStream = createWriteStream(systemLogPath, { flags: "a" });

    this.infoLogger = pino(
      {
        level: "info",
        formatters: {
          level: (label) => ({ level: label }),
        },
        timestamp: pino.stdTimeFunctions.isoTime,
      },
      pino.multistream([{ stream: process.stdout }, { stream: fileStream }]),
    );

    this.errorLogger = pino(
      {
        level: "error",
        formatters: {
          level: (label) => ({ level: label }),
        },
        timestamp: pino.stdTimeFunctions.isoTime,
      },
      pino.multistream([{ stream: process.stderr }, { stream: fileStream }]),
    );

    this.openSdkLogFile();
  }

  private openSdkLogFile(): void {
    const logConfig = cfg.getConfig().log;
    const monthDir = join(logConfig.dir, this.currentMonth);
    ensureDir(monthDir);

    const timestamp = new Date()
      .toISOString()
      .replace(/[-:.]/g, "")
      .slice(0, 14);
    const filename = `${logConfig.file_prefix}_${timestamp}_${this.rotation++}.jsonl`;
    const filepath = join(monthDir, filename);

    if (this.logFile) {
      this.logFile.end();
    }

    const stream = createWriteStream(filepath, { flags: "a" });
    stream.on("error", (error) => {
      if (this.logFile === stream) this.logFile = null;
      this.errorLogger?.error({ err: error }, "SDK log stream failed");
    });
    this.logFile = stream;
    this.currentSdkLogName = `${this.currentMonth}/${filename}`;
    try {
      this.currentSize = statSync(filepath).size;
    } catch {
      this.currentSize = 0;
    }

    if (this.infoLogger) {
      this.infoLogger.info(`SDK log file opened: ${filepath}`);
    }
  }

  private rotateIfNeeded(): void {
    const logConfig = cfg.getConfig().log;
    const now = new Date();
    const nowMonth = now.toISOString().slice(0, 7);
    const nowDay = now.toISOString().slice(0, 10);

    if (nowMonth !== this.currentMonth) {
      this.currentMonth = nowMonth;
      this.currentDay = nowDay;
      this.rotate();
      return;
    }

    if (logConfig.rotate_daily && nowDay !== this.currentDay) {
      this.currentDay = nowDay;
      this.rotate();
      return;
    }

    if (this.currentSize >= logConfig.max_size) {
      this.rotate();
    }
  }

  private rotate(): void {
    this.currentSize = 0;
    this.openSdkLogFile();
  }

  public async writeSdkLog(data: string): Promise<void> {
    this.rotateIfNeeded();
    if (!this.logFile) this.openSdkLogFile();
    const stream = this.logFile;
    if (!stream) throw new Error("SDK log stream is unavailable");
    const content = data + "\n";
    this.currentSize += Buffer.byteLength(content);
    await new Promise<void>((resolve, reject) => {
      stream.write(content, (error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }

  public getInfoLogger(): pino.Logger | null {
    return this.infoLogger;
  }

  public getErrorLogger(): pino.Logger | null {
    return this.errorLogger;
  }

  public getCurrentSdkLogName(): string | null {
    return this.currentSdkLogName;
  }

  public close(): void {
    if (this.logFile) {
      this.logFile.end();
      this.logFile = null;
    }
    this.currentSdkLogName = null;
  }
}

export const logger = new Logger();
