import type { GlimoStatus } from '@glimo/spec';
import { describe, expect, it } from 'vitest';
import { aiFrom, sessionsOf } from '../src/lib/ais';

const agent = (id: string) => ({ agent: { id, name: id }, state: 'working' }) as GlimoStatus;
const ids = (list: GlimoStatus[]) => list.map((status) => status.agent.id);

describe('a character for each AI', () => {
  const all = [agent('cc-shop-ab12'), agent('cx-shop-cd34'), agent('sales')];

  it('splits the sessions, and leaves none out', () => {
    expect(ids(sessionsOf(all, 'codex'))).toEqual(['cx-shop-cd34']);
    expect(ids(sessionsOf(all, 'claude'))).toEqual(['cc-shop-ab12', 'sales']);
    expect(sessionsOf(all, undefined)).toEqual(all);
  });

  it('takes only the AIs it knows from the address', () => {
    expect(aiFrom('codex')?.name).toBe('Codex');
    expect(aiFrom('other')).toBeUndefined();
    expect(aiFrom(null)).toBeUndefined();
  });
});
