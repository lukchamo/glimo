import { describe, expect, it } from 'vitest';
// @ts-expect-error The Rive builders are plain JavaScript with no type declarations.
import { pastimes } from '../rive/pastimes.mjs';
import { PASTIMES, reactionIndex } from '../src/components/RiveCharacter';

// The builders take helpers; here, plain numbers in and out.
const helpers = { R: (d: number) => d, k: (keys: number[][]) => keys, up: 150, chin: 114 };

describe('pastimes', () => {
  it('the page asks for each pastime by the number the Rive file plays it at', () => {
    expect(PASTIMES.map(reactionIndex)).toEqual([6, 7, 8]);
    const built = pastimes(helpers);
    expect(built.map(([, name]: [string, string]) => name)).toEqual([
      'Estirarse',
      'Mirar',
      'Bostezar',
    ]);
  });

  it('moves only rotation, scale and position', () => {
    const built = pastimes(helpers);
    for (const [, , , tracks] of built) {
      for (const key of Object.keys(tracks)) {
        expect(key.split(' ')[1]).toMatch(/^(rotation|scaleX|scaleY|x|y)$/);
      }
    }
  });
});
