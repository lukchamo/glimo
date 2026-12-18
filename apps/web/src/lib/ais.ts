// The AIs the desktop app listens to. Each one has its own character on the screen.
import type { GlimoStatus } from '@glimo/spec';

/** In the order they are shown. Product names: the same in every language. */
export const AIS = [
  { id: 'claude', name: 'Claude Code' },
  { id: 'codex', name: 'Codex' },
] as const;
export type Ai = (typeof AIS)[number]['id'];

export const aiFrom = (value: string | null) => AIS.find((ai) => ai.id === value);

/**
 * One AI's sessions. The runner names Codex's `cx-` (packages/cli/bin/claude-hook.mjs);
 * anything else goes with Claude Code's, so no glim is left without a character.
 */
export function sessionsOf(agents: GlimoStatus[], ai: Ai | undefined): GlimoStatus[] {
  if (!ai) return agents;
  return agents.filter((status) => status.agent.id.startsWith('cx-') === (ai === 'codex'));
}
