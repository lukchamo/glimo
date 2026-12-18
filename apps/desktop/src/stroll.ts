// A little walk now and then, so the character feels alive without getting in the way:
// a few steps to one side, never far from where you put it, never off the screen.
// Pure, so it is tested without Electron.

/** How far one walk goes, in pixels. */
export const STEP_MIN = 30;
export const STEP_MAX = 70;
/** How far from its spot it may wander, either side. */
export const WANDER = 120;
/** How long one walk takes. */
export const STROLL_MS = 1500;

export interface Span {
  /** Left edge of the window now. */
  x: number;
  /** Left edge of its spot: where you left it. */
  home: number;
  /** The screen's usable area, horizontally. */
  left: number;
  right: number;
  /** The window's width. */
  width: number;
}

/**
 * How many pixels to walk (negative is left), or 0 to stay. Random side, but back towards
 * its spot when it has wandered far, and never past the screen's edge.
 */
export function planStroll(span: Span, random: () => number = Math.random): number {
  const offset = span.x - span.home;
  const length = Math.round(STEP_MIN + random() * (STEP_MAX - STEP_MIN));
  let side = random() < 0.5 ? -1 : 1;
  if (offset + side * length > WANDER || offset + side * length < -WANDER) side = -side;
  const target = Math.min(
    Math.max(span.x + side * length, span.left),
    span.right - span.width,
    span.home + WANDER,
  );
  const bounded = Math.max(target, span.home - WANDER);
  return bounded - span.x;
}

/** Where the window is `elapsed` ms into a walk of `dx` from `from`: gentle start and stop. */
export function strollAt(from: number, dx: number, elapsed: number): number {
  const t = Math.min(Math.max(elapsed / STROLL_MS, 0), 1);
  const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
  return Math.round(from + dx * eased);
}
