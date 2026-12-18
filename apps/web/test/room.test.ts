import type { GlimoStatus } from '@glimo/spec';
import { describe, expect, it } from 'vitest';
import { avatarFor, characterFor, roomGesture, seatsFor } from '../src/components/Room';

const status = (state: GlimoStatus['state'], tools: string[] = []): GlimoStatus =>
  ({
    agent: { id: 'agent-1', name: 'Agent' },
    state,
    updatedAt: '2026-01-01T00:00:00.000Z',
    tools,
  }) as GlimoStatus;

describe('workshop room', () => {
  it('plays the room gestures for status changes and throttled tools', () => {
    expect(roomGesture(status('working'), status('done'), 0)).toBe('cheer');
    expect(roomGesture(status('working'), status('waiting'), 0)).toBe('talk');
    expect(roomGesture(status('working'), status('blocked'), 0)).toBe('talk');
    expect(roomGesture(status('sleeping'), status('working'), 0)).toBe('nod');
    expect(roomGesture(status('blocked'), status('working'), 0)).toBe('relief');
    const before = status('working', ['read']);
    const after = status('working', ['read', 'write']);
    expect(roomGesture(before, after, 0)).toBeNull();
    expect(roomGesture(before, after, 15_000)).toBe('tool');
  });

  it('does not treat the first status or unchanged status as news', () => {
    const current = status('working');
    expect(roomGesture(undefined, current, 0)).toBeNull();
    expect(roomGesture(current, current, 0)).toBeNull();
  });

  it('uses the selected character for Claude Code and Codex sessions', () => {
    const characters = { claude: 'buddy' as const, codex: 'lighthouse' as const };
    expect(characterFor('cc-session-1', characters)).toBe('buddy');
    expect(characterFor('cx-session-1', characters)).toBe('lighthouse');
  });

  it('keeps the stable avatar fallback for other ids or missing choices', () => {
    expect(characterFor('other-session', { claude: 'buddy' })).toBe(avatarFor('other-session'));
    expect(characterFor('cc-session-1', {})).toBe(avatarFor('cc-session-1'));
    expect(characterFor('cx-session-1', {})).toBe(avatarFor('cx-session-1'));
  });

  it('uses a front row first and adds a higher row for more than four agents', () => {
    expect(seatsFor(4).every((seat) => seat.y === 59)).toBe(true);
    expect(seatsFor(4).map((seat) => seat.x)).toEqual([20, 40, 60, 80]);
    expect(
      seatsFor(6)
        .slice(0, 4)
        .every((seat) => seat.y === 59),
    ).toBe(true);
    expect(
      seatsFor(6)
        .slice(4)
        .every((seat) => seat.y === 31),
    ).toBe(true);
  });
});
