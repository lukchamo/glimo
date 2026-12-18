import { describe, expect, it } from 'vitest';
import { createSwing } from '../src/lib/swing';

// Held by the head: the centre of mass is 60 px below the grip.
const byHead = () => createSwing({ x: 80, y: 40 }, { x: 80, y: 100 });

/** Moves the hand `px` pixels to the side every 16 ms frame, `frames` times; answers each angle. */
function move(swing: ReturnType<typeof byHead>, from: number, px: number, frames: number) {
  const angles: number[] = [];
  let x = from;
  for (let i = 0; i < frames; i++) {
    x += px;
    angles.push(swing.hold(16, { x, y: 300 }));
  }
  return { angles, x };
}

describe('swing', () => {
  it('held still, it hangs as drawn', () => {
    const swing = byHead();
    const { angles } = move(swing, 0, 0, 60);
    expect(Math.abs(angles.at(-1) ?? 1)).toBeLessThan(0.01);
  });

  it('starting to the right, the body lags behind to the left', () => {
    const swing = byHead();
    move(swing, 0, 0, 2);
    const { angles } = move(swing, 0, 6, 6);
    // Clockwise is positive, and swinging the body to the left is clockwise around the head.
    expect(angles.at(-1)).toBeGreaterThan(0);
  });

  it('measures the force: a hard fling swings far more than a gentle drag', () => {
    const gentle = byHead();
    move(gentle, 0, 0, 2);
    const soft = Math.max(...move(gentle, 0, 2, 20).angles.map(Math.abs));
    const hard = byHead();
    move(hard, 0, 0, 2);
    const strong = Math.max(...move(hard, 0, 40, 20).angles.map(Math.abs));
    expect(soft).toBeLessThan(20);
    expect(strong).toBeGreaterThan(soft * 4);
  });

  it('turning back carries on from where it is, never jumping', () => {
    const swing = byHead();
    move(swing, 0, 0, 2);
    const there = move(swing, 0, 30, 15);
    const back = move(swing, there.x, -30, 15);
    const all = [...there.angles, ...back.angles];
    for (let i = 1; i < all.length; i++) {
      // At most the fastest spin for one frame: no snap back to upright.
      expect(Math.abs((all[i] ?? 0) - (all[i - 1] ?? 0))).toBeLessThanOrEqual(
        0.03 * 16 * (180 / Math.PI) + 1e-6,
      );
    }
  });

  it('shaken hard it turns over and comes down dizzy; a short tug does not', () => {
    const shaken = byHead();
    let x = 0;
    for (let round = 0; round < 6; round++) x = move(shaken, x, round % 2 ? -45 : 45, 12).x;
    expect(shaken.dizzy()).toBe(true);
    const tugged = byHead();
    move(tugged, 0, 0, 2);
    move(tugged, 0, 8, 6);
    expect(tugged.dizzy()).toBe(false);
  });

  it('let go, it stands up again and stops', () => {
    const swing = byHead();
    let x = 0;
    for (let round = 0; round < 4; round++) x = move(swing, x, round % 2 ? -40 : 40, 10).x;
    let frames = 0;
    while (!swing.settled() && frames < 400) {
      swing.fall(16);
      frames++;
    }
    expect(swing.settled()).toBe(true);
    // Upright again, maybe a whole turn or two further round.
    const rest = ((swing.fall(16) % 360) + 360) % 360;
    expect(Math.min(rest, 360 - rest)).toBeLessThan(1);
  });
});
