// The state a floating glim shows: "done" is news for a while (SETTLE_MS) and "tired" a moment
// (REST_MS), then the agent is simply free again and goes back to its idle round (coffee,
// thinking, notes, a wave).
// After a long time with no news at all (DOZE_MS) it dozes off, and any news wakes it.
// One timer per change, not a loop: it fires once, when the shown state should change.

import { nextSettle, settledState } from '@glimo/glim';
import type { GlimoStatus, GlimState } from '@glimo/spec';
import { useEffect, useReducer } from 'react';

export function useSettled(agent: GlimoStatus | undefined): GlimState | undefined {
  const [tick, rerender] = useReducer((n: number) => n + 1, 0);
  const state = agent?.state;
  const updatedAt = agent?.updatedAt;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `tick` schedules the next change after each one.
  useEffect(() => {
    if (!state || !updatedAt) return;
    const wait = nextSettle({ state, updatedAt }, Date.now());
    if (wait === null) return;
    const timer = setTimeout(rerender, wait + 50);
    return () => clearTimeout(timer);
  }, [state, updatedAt, tick]);

  return agent ? settledState(agent, Date.now()) : undefined;
}
