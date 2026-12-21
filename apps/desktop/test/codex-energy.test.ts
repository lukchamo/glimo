import { describe, expect, it } from 'vitest';
import { energySteps, outOfUsage, STILL_BUSY_MS } from '../src/codex-energy.js';

const NOW = Date.parse('2026-12-21T19:00:00Z');
const RESET = NOW + 24 * 24 * 60 * 60 * 1000;
const spent = { used: 100, resetsAt: RESET };
const glim = (id: string, state: string, ago = 60_000) => ({
  agent: { id },
  state,
  updatedAt: new Date(NOW - ago).toISOString(),
});
const none = new Map<string, number>();

describe('Codex out of usage', () => {
  it('tires every Codex glim, open or in a session, and nobody else', () => {
    const glims = [glim('cx-open', 'idle'), glim('cx-glimo-1', 'done'), glim('cc-glimo-1', 'idle')];
    expect(energySteps(spent, glims, none, NOW)).toEqual({
      tire: ['cx-open', 'cx-glimo-1'],
      wake: [],
    });
  });

  it('does nothing below 100%, past the reset or without a reading', () => {
    const glims = [glim('cx-open', 'idle')];
    const nothing = { tire: [], wake: [] };
    expect(energySteps({ used: 99, resetsAt: RESET }, glims, none, NOW)).toEqual(nothing);
    expect(energySteps({ used: 100, resetsAt: NOW }, glims, none, NOW)).toEqual(nothing);
    expect(energySteps(null, glims, none, NOW)).toEqual(nothing);
  });

  it('lets a turn that is still going finish, then tires it if it went quiet', () => {
    expect(energySteps(spent, [glim('cx-a', 'working', 1000)], none, NOW).tire).toEqual([]);
    expect(energySteps(spent, [glim('cx-a', 'working', STILL_BUSY_MS)], none, NOW).tire).toEqual([
      'cx-a',
    ]);
  });

  it('never covers a question to the person', () => {
    expect(energySteps(spent, [glim('cx-a', 'waiting')], none, NOW).tire).toEqual([]);
  });

  it('wakes up once there is usage again, and only the ones it tired', () => {
    const glims = [glim('cx-open', 'tired'), glim('cx-other', 'tired')];
    const held = new Map([['cx-open', RESET]]);
    expect(energySteps(spent, glims, held, NOW).wake).toEqual([]);
    expect(energySteps({ used: 3, resetsAt: RESET }, glims, held, NOW).wake).toEqual(['cx-open']);
    // The reading expires with the limit: its own date is enough.
    expect(energySteps(null, glims, held, NOW).wake).toEqual([]);
    expect(energySteps(null, glims, held, RESET).wake).toEqual(['cx-open']);
  });

  it('says when it comes back', () => {
    const far = new Date(2027, 0, 14, 20, 38).getTime();
    expect(outOfUsage(far, 'es', NOW)).toBe('Me quedé sin uso. Vuelvo el 14 de enero');
    expect(outOfUsage(far, 'en', NOW)).toBe("I ran out of usage. I'll be back on January 14");
    const at = (hour: number) => new Date(2027, 0, 14, hour, 5).getTime();
    expect(outOfUsage(at(1), 'es', at(1) - 60_000)).toBe('Me quedé sin uso. Vuelvo a la 1:05');
    expect(outOfUsage(at(13), 'es', at(13) - 60_000)).toBe('Me quedé sin uso. Vuelvo a las 13:05');
  });
});
