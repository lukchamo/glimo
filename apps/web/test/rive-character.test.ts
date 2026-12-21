import { describe, expect, it } from 'vitest';
import { drawingSurfaceRatio } from '../src/components/RiveCharacter';

describe('Rive drawing surface ratio', () => {
  it('restores two times the untransformed size when the canvas is scaled down', () => {
    const ratio = drawingSurfaceRatio(120, 66, 66, 1);

    expect(ratio * 66).toBe(240);
  });

  it('includes the device pixel ratio', () => {
    const ratio = drawingSurfaceRatio(120, 120, 120, 2);

    expect(ratio * 120).toBe(480);
  });

  it("caps the extra pixels at 512, never below the screen's own sharpness", () => {
    expect(drawingSurfaceRatio(300, 300, 300, 1) * 300).toBe(512);
    expect(drawingSurfaceRatio(1200, 1200, 900, 3)).toBe(3);
  });
});
