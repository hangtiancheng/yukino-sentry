import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { decodeStoredReports, MAX_STORED_BYTES } from "./stored-report.js";

const CHUNK = 64 * 1024;

export interface LogSnapshot {
  name: string;
  fullPath: string;
  size: number;
  mtime: number;
  ino: number;
}

async function* chunks(
  file: LogSnapshot,
  reverse: boolean,
  start = 0,
  signal?: AbortSignal,
) {
  if (file.size <= start) return;
  const handle = await open(
    file.fullPath,
    constants.O_RDONLY | constants.O_NOFOLLOW,
  );
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.ino !== file.ino || stat.size < file.size)
      return;
    for (let offset = start; offset < file.size;) {
      signal?.throwIfAborted();
      const length = Math.min(CHUNK, file.size - offset);
      const position = reverse ? file.size - offset - length : offset;
      const block = Buffer.allocUnsafe(length);
      for (let read = 0; read < length;) {
        const { bytesRead } = await handle.read(
          block,
          read,
          length - read,
          position + read,
        );
        if (!bytesRead) return;
        read += bytesRead;
      }
      yield block;
      offset += length;
    }
  } finally {
    await handle.close();
  }
}

// Count committed JSONL records without decoding payloads. An incomplete write
// contributes only after its newline is visible in a later snapshot.
export async function countLines(file: LogSnapshot, start: number) {
  let lines = 0;
  for await (const block of chunks(file, false, start)) {
    for (let i = block.indexOf(10); i >= 0; i = block.indexOf(10, i + 1))
      lines++;
  }
  return lines;
}

// Read newest uploads first so a bounded dashboard query can stop early.
// Join raw bytes before decoding since a UTF-8 character can straddle blocks.
export async function* readNewest(file: LogSnapshot, signal?: AbortSignal) {
  let parts: Buffer[] = [];
  let length = 0;
  let committed = false;
  function prepend(part: Buffer) {
    length += part.length;
    if (committed && length <= MAX_STORED_BYTES) parts.push(part);
  }
  function decode() {
    if (!committed || !length || length > MAX_STORED_BYTES) return [];
    try {
      return decodeStoredReports(
        JSON.parse(Buffer.concat(parts.reverse()).toString("utf8")),
      ).reverse();
    } catch {
      return [];
    }
  }
  for await (const block of chunks(file, true, 0, signal)) {
    let end = block.length;
    while (end > 0) {
      const newline = block.lastIndexOf(10, end - 1);
      prepend(block.subarray(newline + 1, end));
      if (newline < 0) break;
      yield* decode();
      committed = true;
      parts = [];
      length = 0;
      end = newline;
    }
  }
  yield* decode();
}
