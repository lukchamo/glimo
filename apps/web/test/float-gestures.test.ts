import { createStatus, type GlimoStatus } from '@glimo/spec';
import { describe, expect, it } from 'vitest';
import { quietGesture, TOOL_GESTURE_GAP_MS } from '../src/components/FloatStage';

const claude = (patch: Partial<GlimoStatus> = {}): GlimoStatus =>
  createStatus({ agent: { id: 'claude', name: 'Claude' }, state: 'working', ...patch });

describe('the floating character also turns to a new tool and shakes off being stuck', () => {
  it('shakes it off when it gets unstuck', () => {
    expect(quietGesture(claude({ state: 'blocked' }), claude(), 0)).toBe('relief');
    expect(quietGesture(claude({ state: 'tired' }), claude({ state: 'idle' }), 0)).toBe('relief');
  });

  it('turns to a new kind of tool, but not again within the gap', () => {
    const reading = claude({ tools: ['read'] });
    const writing = claude({ tools: ['write'] });
    expect(quietGesture(reading, writing, TOOL_GESTURE_GAP_MS)).toBe('tool');
    expect(quietGesture(reading, writing, TOOL_GESTURE_GAP_MS - 1)).toBeNull();
    expect(quietGesture(writing, writing, TOOL_GESTURE_GAP_MS)).toBeNull();
  });

  it('does nothing for the first status, and leaves talking to the news bubble', () => {
    expect(quietGesture(undefined, claude({ tools: ['read'] }), TOOL_GESTURE_GAP_MS)).toBeNull();
    expect(
      quietGesture(claude(), claude({ say: 'Something new' }), TOOL_GESTURE_GAP_MS),
    ).toBeNull();
  });
});
