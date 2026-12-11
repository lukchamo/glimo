import { describe, expect, it } from 'vitest';
import { placeAt, turnToward } from '../src/components/Turntable';

describe('turntable', () => {
  it('puts the chosen one in front, biggest and fully lit', () => {
    const front = placeAt(0);
    expect(front.x).toBe(0);
    expect(front.scale).toBe(1);
    expect(front.light).toBe(1);
    for (const angle of [90, -90, 180]) {
      expect(placeAt(angle).scale).toBeLessThan(1);
      expect(placeAt(angle).y).toBeLessThan(front.y);
    }
  });

  it('never jumps when going round: the back is the same from either side', () => {
    expect(placeAt(180)).toEqual(placeAt(-180));
    expect(placeAt(90).x).toBe(-placeAt(-90).x);
  });

  it('turns the shortest way to a character', () => {
    expect(turnToward(0, 1)).toBe(1);
    expect(turnToward(0, 3)).toBe(-1);
    expect(turnToward(7, 0)).toBe(8);
    expect(turnToward(-1, 3)).toBe(-1);
  });
});
