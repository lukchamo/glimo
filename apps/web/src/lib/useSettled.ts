// The state a floating glim shows: "done" is news for a while (SETTLE_MS), then the agent
// is simply free again and goes back to its idle round (coffee, thinking, notes, a wave).
// One timer per done, not a loop: it fires once, when the check mark should go.

import { SETTLE_MS, settledState } from '@glimo/glim';
import type { GlimoStatus, GlimState } from '@glimo/spec';
import { useEffect, useReducer } from 'react';

export function useSettled(agent: GlimoStatus | undefined): GlimState | undefined {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const state = agent?.state;
  const updatedAt = agent?.updatedAt;

  useEffect(() => {
    if (state !== 'done' || !updatedAt) return;
    const wait = Date.parse(updatedAt) + SETTLE_MS - Date.now();
    if (!(wait > 0)) return;
    const timer = setTimeout(rerender, wait + 50);
    return () => clearTimeout(timer);
  }, [state, updatedAt]);

  return agent ? settledState(agent, Date.now()) : undefined;
}
