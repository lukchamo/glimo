// The character held by one point, as a pendulum. The point you hold is the only support:
// the rest hangs from it under gravity and is thrown about by how the hand accelerates.
// A gentle drag barely sways it; a hard fling swings it over the top, and turning the other
// way carries on from wherever it is, with the speed it already has. Pure: the caller feeds
// it time and the hand's position, and draws the angle it answers.

/** Pull of gravity, in pixels per millisecond squared. Tuned with damping (AIR) so a gentle
 * drag sways it a little and a hard shake turns it over the top. */
const GRAVITY = 0.006;
/** How fast a swing fades while you hold it (per millisecond): about a quarter of a second. */
const AIR = 0.004;
/** Let go: how hard it turns back upright, and how much that settles. */
const UPRIGHT = 0.00012;
const SETTLE = 0.016;
/** Never faster than this (radians per millisecond): a full turn in about 0.2 s. */
const MAX_SPIN = 0.03;
/** Steps longer than this are cut up, so a slow frame cannot blow the sum up. */
const MAX_STEP_MS = 8;
/** How much of the hand's push reaches it: less, and it takes a real shake to turn it over. */
const HAND_GAIN = 0.5;
/** How much of each new hand speed reading counts: hand jitter is not a push. */
const HAND_SMOOTHING = 0.5;
/**
 * Dizzy when let go: it went right round at least once, or swung about a lot (radians in
 * total). Swaying back and forth a bit is not enough.
 */
export const DIZZY_LOOP = 2 * Math.PI;
export const DIZZY_TURN = 8 * Math.PI;

type Point = { x: number; y: number };

/**
 * `grip`: where you hold it and `center`: its centre of mass, both in its own pixels, upright.
 * The answer is the rotation to draw around the grip, in degrees (clockwise is positive).
 */
export function createSwing(grip: Point, center: Point) {
  const dx = center.x - grip.x;
  const dy = center.y - grip.y;
  // At least a little lever, so a grip right on the centre still swings.
  const length = Math.max(Math.hypot(dx, dy), 24);
  // The angle of the centre from straight below the grip; upright it is where it is drawn.
  const drawn = Math.atan2(-dx, dy);
  let angle = drawn;
  let spin = 0;
  /** How far it is from how it is drawn, the short way round (radians, -π to π). */
  const offUpright = () => Math.atan2(Math.sin(angle - drawn), Math.cos(angle - drawn));
  let turned = 0;
  let farthest = 0;
  let hand: Point | null = null;
  let handSpeed: Point = { x: 0, y: 0 };
  let handPush: Point = { x: 0, y: 0 };

  const integrate = (dt: number, held: boolean) => {
    let left = dt;
    while (left > 0) {
      const h = Math.min(left, MAX_STEP_MS);
      left -= h;
      let accel: number;
      if (held) {
        // Gravity and the hand: in the hand's frame the push is the other way.
        accel =
          (handPush.x * Math.cos(angle) - (GRAVITY - handPush.y) * Math.sin(angle)) / length -
          AIR * spin;
      } else {
        // Let go: it stands up again, back to how it is drawn, the short way round.
        accel = -UPRIGHT * offUpright() - SETTLE * spin;
      }
      spin = Math.max(-MAX_SPIN, Math.min(MAX_SPIN, spin + accel * h));
      angle += spin * h;
      if (held) {
        turned += Math.abs(spin * h);
        farthest = Math.max(farthest, Math.abs(angle - drawn));
      }
    }
  };

  const degrees = () => ((angle - drawn) * 180) / Math.PI;

  return {
    /** Held: `dt` milliseconds went by and the hand is at `at` (screen pixels). */
    hold(dt: number, at: Point): number {
      if (dt <= 0) return degrees();
      if (hand) {
        const speed = { x: (at.x - hand.x) / dt, y: (at.y - hand.y) / dt };
        const smooth = {
          x: handSpeed.x + (speed.x - handSpeed.x) * HAND_SMOOTHING,
          y: handSpeed.y + (speed.y - handSpeed.y) * HAND_SMOOTHING,
        };
        handPush = {
          x: (HAND_GAIN * (smooth.x - handSpeed.x)) / dt,
          y: (HAND_GAIN * (smooth.y - handSpeed.y)) / dt,
        };
        handSpeed = smooth;
      }
      hand = at;
      integrate(dt, true);
      return degrees();
    },
    /** Let go: `dt` milliseconds went by. */
    fall(dt: number): number {
      if (dt > 0) integrate(dt, false);
      return degrees();
    },
    /** Back upright and still, after it was let go. */
    settled(): boolean {
      return Math.abs(offUpright()) < 0.03 && Math.abs(spin) < 0.002;
    },
    /** Did it turn enough while held to come down dizzy? */
    dizzy(): boolean {
      return farthest >= DIZZY_LOOP || turned >= DIZZY_TURN;
    },
  };
}
