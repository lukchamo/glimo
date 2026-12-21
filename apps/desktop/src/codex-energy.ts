// Codex out of usage. Its hooks say nothing about it, so a Codex that could not answer looked
// ready and quiet. Its own reading (usage.ts) does say it: at 100% its glims get tired, and
// they wake up when the limit resets or there is room again.

import type { Usage } from './usage.js';

/** A turn can still be running on the last of it: a glim that spoke this recently is let be. */
export const STILL_BUSY_MS = 30_000;

interface Glim {
  agent: { id: string };
  state: string;
  updatedAt: string;
}

/**
 * Which of Codex's glims run out of energy now and which wake up. `held` are the ones already
 * tired for this, each with the time its limit resets. A missing reading decides nothing. One
 * that waits for the person keeps asking. Pure.
 */
export function energySteps(
  usage: Usage | null,
  glims: readonly Glim[],
  held: ReadonlyMap<string, number>,
  now = Date.now(),
): { tire: string[]; wake: string[] } {
  const out = usage !== null && usage.used >= 100 && usage.resetsAt > now;
  const tire: string[] = [];
  const wake: string[] = [];
  for (const { agent, state, updatedAt } of glims) {
    if (!agent.id.startsWith('cx-')) continue;
    const resetsAt = held.get(agent.id);
    if (state === 'tired') {
      const over = usage ? !out : resetsAt !== undefined && resetsAt <= now;
      if (resetsAt !== undefined && over) wake.push(agent.id);
      continue;
    }
    const busy = state === 'working' || state === 'thinking';
    if (!out || state === 'waiting') continue;
    if (busy && now - Date.parse(updatedAt) < STILL_BUSY_MS) continue;
    tire.push(agent.id);
  }
  return { tire, wake };
}

/** What it says: when it comes back, as a time today or as a date. */
export function outOfUsage(resetsAt: number, locale: string, now = Date.now()): string {
  const es = locale.startsWith('es');
  const soon = resetsAt - now <= 24 * 60 * 60 * 1000;
  const when = new Date(resetsAt);
  const text = new Intl.DateTimeFormat(
    es ? 'es' : 'en',
    soon ? { hour: 'numeric', minute: '2-digit' } : { month: 'long', day: 'numeric' },
  ).format(when);
  if (!es) return `I ran out of usage. I'll be back ${soon ? 'at' : 'on'} ${text}`;
  const article = !soon ? 'el' : when.getHours() === 1 ? 'a la' : 'a las';
  return `Me quedé sin uso. Vuelvo ${article} ${text}`;
}
