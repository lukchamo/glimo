// Reactions: short, one-off gestures a glim plays when something real happens to its agent.
// They sit on top of the state motion and never change the eyes, colour or signal, which
// keep carrying the state. Every reaction comes from data (a new status or a decision),
// never from a timer: if a glim reacts, something happened.

import type { GlimoStatus, GlimState } from '@glimo/spec';

export type Reaction =
  /** Got your answer or decision: a quick nod. */
  | 'nod'
  /** You approved what it asked for: a happy little jump. */
  | 'cheer'
  /** It has something new to tell you (same state, new `say`): it perks up to speak. */
  | 'talk'
  /** It picked up a new tool: it turns to grab it. */
  | 'tool'
  /** It got unstuck (blocked or out of energy, now back at it): it shakes it off. */
  | 'relief';

export const REACTIONS: readonly Reaction[] = ['nod', 'cheer', 'talk', 'tool', 'relief'];

/** Decisions that give the agent what it asked for. Anything else is acknowledged with a nod. */
const GRANTING_ACTIONS = new Set(['approve', 'resume', 'retry', 'renew-access', 'raise-limit']);

const STUCK: ReadonlySet<GlimState> = new Set(['blocked', 'tired']);
const BACK_AT_IT: ReadonlySet<GlimState> = new Set(['idle', 'thinking', 'working', 'done']);

/** How the glim answers a person's decision about one of its actions. */
export function reactionToAction(actionId: string): Reaction {
  return GRANTING_ACTIONS.has(actionId) ? 'cheer' : 'nod';
}

/**
 * The reaction that a new status of the same agent deserves, or null. Pure, so the live
 * vitrina can call it on every update and the result is easy to test.
 * State changes already have their own entrance (blink and pop); only getting unstuck adds
 * a reaction on top, because that moment is worth noticing.
 */
export function reactionBetween(
  previous: GlimoStatus | undefined,
  next: GlimoStatus,
): Reaction | null {
  if (!previous || previous.agent.id !== next.agent.id) return null;
  if (previous.state !== next.state) {
    return STUCK.has(previous.state) && BACK_AT_IT.has(next.state) ? 'relief' : null;
  }
  const before = new Set(previous.tools ?? []);
  if ((next.tools ?? []).some((tool) => !before.has(tool))) return 'tool';
  if (next.say && next.say !== previous.say) return 'talk';
  return null;
}
