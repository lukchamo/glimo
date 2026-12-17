import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type UsageStorage,
  usageLeft,
  usageRenewal,
  usageStaysVisible,
  usageTone,
} from '../src/lib/usage';

// A page just opened each time: it remembers what it already said.
let shouldWarnUsage: typeof import('../src/lib/usage').shouldWarnUsage;
beforeEach(async () => {
  vi.resetModules();
  ({ shouldWarnUsage } = await import('../src/lib/usage'));
});

const usage = (
  used: number,
  resetsAt = Date.UTC(2027, 0, 14, 12),
): { used: number; resetsAt: number } => ({ used, resetsAt });

describe('Codex usage display rules', () => {
  it('shows what is left and changes the battery at 80% and 90% used', () => {
    expect(usageLeft(usage(79))).toBe(21);
    expect(usageLeft(usage(80))).toBe(20);
    expect(usageTone(usage(79))).toBe('teal');
    expect(usageTone(usage(80))).toBe('yellow');
    expect(usageTone(usage(89))).toBe('yellow');
    expect(usageTone(usage(90))).toBe('red');
    expect(usageStaysVisible(usage(89))).toBe(false);
    expect(usageStaysVisible(usage(90))).toBe(true);
  });

  it('formats dates and times in English and Spanish', () => {
    const now = Date.UTC(2027, 0, 1, 12);
    const date = Date.UTC(2027, 0, 14, 12);
    expect(usageRenewal(date, 'en', now)).toBe('on January 14');
    expect(usageRenewal(date, 'es', now)).toBe('el 14 de enero');
    // Local time on purpose: it is read on the person's own clock.
    const noon = new Date(2027, 0, 1, 12).getTime();
    const at = (hour: number) => new Date(2027, 0, 1, hour, 40).getTime();
    expect(usageRenewal(at(15), 'en', noon)).toMatch(/^at 3:40\sPM$/);
    expect(usageRenewal(at(15), 'es', noon)).toBe('a las 15:40');
    expect(usageRenewal(at(25), 'es', noon)).toBe('a la 1:40');
  });

  it('warns once per reset period, including small reset-time movements', () => {
    const stored = new Map<string, string>();
    const storage: UsageStorage = {
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, value) => {
        stored.set(key, value);
      },
    };
    expect(shouldWarnUsage(usage(89), storage)).toBe(false);
    expect(shouldWarnUsage(usage(90), storage)).toBe(true);
    expect(shouldWarnUsage(usage(93, Date.UTC(2027, 0, 14, 12) + 3 * 60_000), storage)).toBe(false);
    expect(shouldWarnUsage(usage(91, Date.UTC(2027, 1, 14, 12)), storage)).toBe(true);
  });

  it('rounds what is left', () => {
    expect(usageLeft(usage(5.3))).toBe(95);
  });

  it('still warns, and only once, when storage is unavailable or throws', () => {
    const storage: UsageStorage = {
      getItem: () => {
        throw new Error('unavailable');
      },
      setItem: () => {
        throw new Error('unavailable');
      },
    };
    expect(shouldWarnUsage(usage(90), storage)).toBe(true);
    expect(shouldWarnUsage(usage(91), storage)).toBe(false);
    expect(shouldWarnUsage(usage(91))).toBe(false);
  });
});
