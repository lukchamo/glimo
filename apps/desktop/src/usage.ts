// Codex usage from the ends of its session files. Session lines contain conversations, so
// this reader returns only the percentage and reset time and silently skips anything odd.

import type { Dirent } from 'node:fs';
import { open, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

export interface Usage {
  used: number;
  resetsAt: number;
}

interface UsageFiles {
  readdir(dir: string, options: { withFileTypes: true }): Promise<Dirent[]>;
  stat(path: string): Promise<{ mtimeMs: number }>;
  readTail(path: string, maxBytes: number): Promise<string>;
}

const MAX_FILES = 20;
const TAIL_BYTES = 256 * 1024;

const files: UsageFiles = {
  readdir,
  stat,
  async readTail(path, maxBytes) {
    const handle = await open(path, 'r');
    try {
      const info = await handle.stat();
      const length = Math.min(info.size, maxBytes);
      const buffer = Buffer.alloc(length);
      await handle.read(buffer, 0, length, info.size - length);
      return buffer.toString('utf8');
    } finally {
      await handle.close();
    }
  },
};

/** Parse one Codex token_count line, returning only a valid, unexpired usage window. */
export function parseUsageLine(
  line: string,
  now = Date.now(),
): (Usage & { timestamp: number }) | null {
  try {
    const event: unknown = JSON.parse(line);
    if (!event || typeof event !== 'object') return null;
    const root = event as Record<string, unknown>;
    const timestamp = Date.parse(typeof root.timestamp === 'string' ? root.timestamp : '');
    const payload = root.payload as Record<string, unknown> | undefined;
    const limits = payload?.rate_limits as Record<string, unknown> | null | undefined;
    if (
      !Number.isFinite(timestamp) ||
      root.type !== 'event_msg' ||
      payload?.type !== 'token_count'
    ) {
      return null;
    }
    if (
      limits === null ||
      !limits ||
      (limits.limit_id !== undefined && limits.limit_id !== 'codex')
    ) {
      return null;
    }
    const windows = [limits.primary, limits.secondary]
      .filter((window): window is Record<string, unknown> => !!window && typeof window === 'object')
      .filter(
        (window) =>
          typeof window.used_percent === 'number' &&
          Number.isFinite(window.used_percent) &&
          typeof window.resets_at === 'number' &&
          Number.isFinite(window.resets_at) &&
          window.resets_at * 1000 > now,
      );
    if (!windows.length) return null;
    const window = windows.reduce((a, b) =>
      (b.used_percent as number) > (a.used_percent as number) ? b : a,
    );
    const resetsAt = (window.resets_at as number) * 1000;
    if (!Number.isFinite(resetsAt) || !Number.isFinite(new Date(resetsAt).getTime())) return null;
    return {
      used: Math.max(0, Math.min(100, window.used_percent as number)),
      resetsAt,
      timestamp,
    };
  } catch {
    return null;
  }
}

async function collect(dir: string, io: UsageFiles, depth = 0): Promise<string[]> {
  if (depth > 3) return [];
  let entries: Dirent[];
  try {
    entries = await io.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const paths: string[] = [];
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isFile() && /^rollout-.*\.jsonl$/.test(entry.name)) paths.push(path);
    else if (entry.isDirectory()) paths.push(...(await collect(path, io, depth + 1)));
  }
  return paths;
}

/** Read no more than the 20 newest files, and return only the newest valid reading. */
export async function readUsage(
  sessionsDir: string,
  now = Date.now(),
  io: UsageFiles = files,
): Promise<Usage | null> {
  const paths = await collect(sessionsDir, io);
  const dated: { path: string; mtime: number }[] = [];
  for (const path of paths) {
    try {
      dated.push({ path, mtime: (await io.stat(path)).mtimeMs });
    } catch {
      // A session can disappear while the directory is being listed.
    }
  }
  dated.sort((a, b) => b.mtime - a.mtime);
  let newest: (Usage & { timestamp: number }) | null = null;
  for (const { path, mtime } of dated.slice(0, MAX_FILES)) {
    // Nothing in a file can be newer than its last change: the rest cannot win.
    if (newest && mtime < newest.timestamp) break;
    let tail: string;
    try {
      tail = await io.readTail(path, TAIL_BYTES);
    } catch {
      continue;
    }
    for (const line of tail.split(/\r?\n/)) {
      // The other lines are the conversation: not even parsed.
      if (!line.includes('"token_count"')) continue;
      const reading = parseUsageLine(line, now);
      if (reading && (!newest || reading.timestamp > newest.timestamp)) newest = reading;
    }
  }
  return newest ? { used: newest.used, resetsAt: newest.resetsAt } : null;
}
