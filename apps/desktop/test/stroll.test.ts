import { describe, expect, it } from 'vitest';
import { planStroll, STEP_MAX, STEP_MIN, STROLL_MS, strollAt, WANDER } from '../src/stroll.js';

const span = { x: 1000, home: 1000, left: 0, right: 1920, width: 220 };
/** A random that answers the given numbers in turn. */
const rolls =
  (...values: number[]) =>
  () =>
    values.shift() ?? 0.5;

describe('planStroll', () => {
  it('walks a few steps to a random side', () => {
    expect(planStroll(span, rolls(0, 0.2))).toBe(-STEP_MIN);
    expect(planStroll(span, rolls(1, 0.9))).toBe(STEP_MAX);
  });

  it('turns back when it would wander too far from its spot', () => {
    const far = { ...span, x: span.home + WANDER - 10 };
    expect(planStroll(far, rolls(1, 0.9))).toBe(-STEP_MAX);
    const farLeft = { ...span, x: span.home - WANDER + 10 };
    expect(planStroll(farLeft, rolls(1, 0.2))).toBe(STEP_MAX);
  });

  it('never leaves the screen', () => {
    const corner = { ...span, x: 1920 - 220 - 10, home: 1920 - 220 - 10 };
    const dx = planStroll(corner, rolls(1, 0.9));
    expect(corner.x + dx + corner.width).toBeLessThanOrEqual(1920);
    const edge = { ...span, x: 10, home: 10 };
    expect(edge.x + planStroll(edge, rolls(0, 0.2))).toBeGreaterThanOrEqual(0);
  });

  it('always stays within reach of its spot', () => {
    for (let i = 0; i < 200; i++) {
      const at = span.home + Math.round((Math.random() * 2 - 1) * WANDER);
      const dx = planStroll({ ...span, x: at });
      expect(Math.abs(at + dx - span.home)).toBeLessThanOrEqual(WANDER);
    }
  });
});

describe('strollAt', () => {
  it('starts and ends where it should, softly', () => {
    expect(strollAt(100, 60, 0)).toBe(100);
    expect(strollAt(100, 60, STROLL_MS / 2)).toBe(130);
    expect(strollAt(100, 60, STROLL_MS)).toBe(160);
    expect(strollAt(100, 60, STROLL_MS * 2)).toBe(160);
    expect(strollAt(100, 60, STROLL_MS / 10) - 100).toBeLessThan(6);
  });
});
