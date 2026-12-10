// Tasks: what the agent is doing right now, shown as a gesture (pencil and paper, a magnifier,
// a hand on the chin...). Only for the moment: a task describes the current status and is
// replaced by the next one, nothing is kept. It never comes from the conversation itself:
// either the agent says it, or it follows from the tools the agent reports.

import type { GlimoStatus, GlimState } from '@glimo/spec';

export type GlimTask =
  /** You asked it something: it thinks the answer through, hand on the chin. */
  | 'think'
  /** Writing an email, a message or a document: pencil and paper. */
  | 'write'
  /** Looking something up on the web: a magnifier. */
  | 'search'
  /** Writing code: a laptop. */
  | 'code'
  /** On a call: phone at the ear. */
  | 'call';

export const TASKS: readonly GlimTask[] = ['think', 'write', 'search', 'code', 'call'];

/** A task only shows while the agent is busy; in any other state the state says it all. */
const BUSY: ReadonlySet<GlimState> = new Set(['thinking', 'working']);

export function showsTask(state: GlimState): boolean {
  return BUSY.has(state);
}

/** Words in a tool name that tell what the agent is doing with it. First match wins. */
const TOOL_HINTS: ReadonlyArray<readonly [GlimTask, readonly string[]]> = [
  ['call', ['phone', 'call', 'voice', 'twilio', 'zoom', 'meet', 'teams']],
  ['code', ['github', 'gitlab', 'git', 'code', 'terminal', 'shell', 'bash', 'docker', 'cursor']],
  [
    'search',
    ['browser', 'web', 'search', 'google', 'bing', 'fetch', 'crawl', 'perplexity', 'reader'],
  ],
  [
    'write',
    ['mail', 'outlook', 'docs', 'doc', 'notion', 'word', 'slack', 'whatsapp', 'message', 'write'],
  ],
];

/** The task a tool name points to, or null when the name says nothing. */
export function taskFromTool(tool: string): GlimTask | null {
  const name = tool.toLowerCase();
  for (const [task, hints] of TOOL_HINTS) {
    if (hints.some((hint) => name.includes(hint))) return task;
  }
  return null;
}

/**
 * The task for a status, or null. Pure, so the vitrina can call it on every update.
 * The newest tool (the last one in the list) wins; thinking with no telling tool means it is
 * working out an answer.
 */
export function taskFromStatus(status: Pick<GlimoStatus, 'state' | 'tools'>): GlimTask | null {
  if (!showsTask(status.state)) return null;
  const tools = status.tools ?? [];
  for (let i = tools.length - 1; i >= 0; i--) {
    const task = taskFromTool(tools[i] as string);
    if (task) return task;
  }
  return status.state === 'thinking' ? 'think' : null;
}

/** How long "done" stays news. After that the agent is simply free again. */
export const SETTLE_MS = 45_000;
/**
 * How long "tired" shows with no news. Tired is a moment (a conversation being compacted, a
 * limit reached), not a place to stay: if nothing else is said, the agent is free again.
 */
export const REST_MS = 10 * 60_000;
/** After this long with no news at all, a free agent dozes off and shows as sleeping. */
export const DOZE_MS = 20 * 60_000;

/** When each state, left with no news, stops showing and the agent is free (idle). */
const FREE_AFTER: Partial<Record<GlimState, number>> = { idle: 0, done: SETTLE_MS, tired: REST_MS };

/**
 * The state to show at `now`. A done older than SETTLE_MS, or a tired older than REST_MS,
 * shows as idle, so a check mark or an empty battery does not stay up for hours while nobody
 * writes. A free agent that has said nothing for DOZE_MS shows as sleeping: it is not working
 * and nothing is coming, which is what sleeping means. Any news wakes it. Every other state
 * (working, thinking, waiting, blocked) is shown as it came, however old: a long task is
 * still a task, and a question still waits for you. Pure, so the vitrina can call it on
 * every render.
 */
export function settledState(
  status: Pick<GlimoStatus, 'state' | 'updatedAt'>,
  now: number,
): GlimState {
  const free = FREE_AFTER[status.state];
  if (free === undefined) return status.state;
  const at = Date.parse(status.updatedAt);
  if (!Number.isFinite(at)) return status.state;
  if (now - at >= DOZE_MS) return 'sleeping';
  if (now - at >= free) return 'idle';
  return status.state;
}

/** Milliseconds until `settledState` changes for this status, or null if it never will. */
export function nextSettle(
  status: Pick<GlimoStatus, 'state' | 'updatedAt'>,
  now: number,
): number | null {
  const free = FREE_AFTER[status.state];
  if (free === undefined) return null;
  const at = Date.parse(status.updatedAt);
  if (!Number.isFinite(at)) return null;
  for (const mark of [free, DOZE_MS]) {
    const wait = at + mark - now;
    if (wait > 0) return wait;
  }
  return null;
}
