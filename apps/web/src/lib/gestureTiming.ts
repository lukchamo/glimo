/**
 * Claude Code reports every tool it uses, sometimes every few seconds: the "new tool" gesture
 * plays at most once in this long per character, so it does not keep turning round.
 */
export const TOOL_GESTURE_GAP_MS = 15_000;
