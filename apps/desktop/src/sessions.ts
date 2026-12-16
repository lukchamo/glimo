// Claude Code sessions that were already open when Glimo started. Their hooks only speak
// when something happens, so a session waiting for you would not show until your next
// message: it looked as if Glimo had not connected. Claude Code keeps one small file per
// open session (~/.claude/sessions/<pid>.json) with its folder and whether it is busy. The
// app reads them once when it starts and shows each session as working or ready, under the
// same name its hooks use, so the next hook simply takes over.
// Only the folder and busy/idle are read: never the session's title or anything it said.
// The file format is Claude Code's own and not documented: anything unexpected is skipped.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface OpenSession {
  sessionId: string;
  cwd: string;
  busy: boolean;
}

type Env = Record<string, string | undefined>;

/** The runner's own way of naming a session's glim (packages/cli/bin/claude-hook.mjs). */
export interface Runner {
  agentFor(
    input: { session_id: string; cwd: string },
    settings?: Record<string, unknown>,
    env?: Env,
  ): { id: string; name: string };
  loadSettings(dir: string, env?: Env): { locale: string } & Record<string, unknown>;
  phrasesFor(locale: string): Record<string, unknown>;
}

/** Whether a process is still running. Signal 0 only asks, it never stops anything. */
export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // It exists but belongs to someone else: still running.
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** One session file, or null when it is not an open interactive session. Pure. */
export function parseSession(
  text: string | null,
  alive: (pid: number) => boolean,
): OpenSession | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text ?? '');
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const { pid, sessionId, cwd, kind, status } = raw as Record<string, unknown>;
  if (typeof pid !== 'number' || typeof sessionId !== 'string' || typeof cwd !== 'string') {
    return null;
  }
  // "claude -p" and other one-off runs have no hooks of their own to take over.
  if (kind !== undefined && kind !== 'interactive') return null;
  if (!alive(pid)) return null;
  return { sessionId, cwd, busy: status === 'busy' };
}

/** The open sessions in Claude Code's sessions folder; none when it cannot be read. */
export function openSessions(dir: string, alive = isAlive): OpenSession[] {
  let names: string[];
  try {
    names = readdirSync(dir).filter((name) => /^\d+\.json$/.test(name));
  } catch {
    return [];
  }
  const found: OpenSession[] = [];
  for (const name of names) {
    let text: string | null = null;
    try {
      text = readFileSync(join(dir, name), 'utf8');
    } catch {
      // Gone between the listing and the read: the session just closed.
    }
    const session = parseSession(text, alive);
    if (session) found.push(session);
  }
  return found;
}

/**
 * The statuses to show for sessions the vitrina does not know yet. Pure: `known` holds the
 * agents it already has, which always win (a hook got there first).
 */
export function seedStatuses(
  sessions: readonly OpenSession[],
  runner: Runner,
  glimoDir: string,
  known: ReadonlySet<string>,
): Record<string, unknown>[] {
  const settings = runner.loadSettings(glimoDir, {});
  const say = runner.phrasesFor(settings.locale);
  const seen = new Set(known);
  const statuses: Record<string, unknown>[] = [];
  for (const { sessionId, cwd, busy } of sessions) {
    const agent = runner.agentFor({ session_id: sessionId, cwd }, settings, {});
    if (seen.has(agent.id)) continue;
    seen.add(agent.id);
    statuses.push({
      agent,
      state: busy ? 'working' : 'idle',
      reason: busy ? 'working' : 'idle',
      say: busy ? say.tool : say.start,
    });
  }
  return statuses;
}
