import { createStatus, type GlimoStatus } from '@glimo/spec';
import { describe, expect, it } from 'vitest';
import { reactionBetween, reactionToAction } from '../src/index.js';

const sales = (patch: Partial<GlimoStatus> = {}): GlimoStatus =>
  createStatus({ agent: { id: 'sales', name: 'Sales' }, state: 'working', ...patch });

describe('reactions come from data', () => {
  it('does nothing for the first status or for another agent', () => {
    expect(reactionBetween(undefined, sales())).toBeNull();
    expect(
      reactionBetween(sales(), sales({ agent: { id: 'support', name: 'Support' } })),
    ).toBeNull();
  });

  it('does nothing when nothing changed', () => {
    expect(reactionBetween(sales({ say: 'Writing' }), sales({ say: 'Writing' }))).toBeNull();
  });

  it('talks when the agent says something new in the same state', () => {
    expect(reactionBetween(sales({ say: 'Writing' }), sales({ say: 'Sent 3 of 12' }))).toBe('talk');
  });

  it('reaches for a tool when a new one appears', () => {
    expect(
      reactionBetween(sales({ tools: ['gmail'] }), sales({ tools: ['gmail', 'hubspot'] })),
    ).toBe('tool');
    expect(
      reactionBetween(sales({ tools: ['gmail', 'hubspot'] }), sales({ tools: ['gmail'] })),
    ).toBeNull();
  });

  it('a new tool wins over a new sentence in the same update', () => {
    expect(
      reactionBetween(sales({ say: 'a', tools: [] }), sales({ say: 'b', tools: ['gmail'] })),
    ).toBe('tool');
  });

  it('shows relief only when it gets unstuck', () => {
    expect(reactionBetween(sales({ state: 'blocked' }), sales({ state: 'working' }))).toBe(
      'relief',
    );
    expect(reactionBetween(sales({ state: 'tired' }), sales({ state: 'idle' }))).toBe('relief');
    expect(reactionBetween(sales({ state: 'blocked' }), sales({ state: 'sleeping' }))).toBeNull();
    expect(reactionBetween(sales({ state: 'thinking' }), sales({ state: 'working' }))).toBeNull();
  });

  it('cheers when the person grants what it asked for, nods for anything else', () => {
    for (const id of ['approve', 'resume', 'retry', 'renew-access', 'raise-limit']) {
      expect(reactionToAction(id)).toBe('cheer');
    }
    for (const id of ['respond', 'open', 'pause', 'undo', 'custom-thing']) {
      expect(reactionToAction(id)).toBe('nod');
    }
  });
});
