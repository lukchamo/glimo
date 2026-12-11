// The glim: Glimo's avatar. Its expression is the agent's real status.
// Usage: <Glim state="waiting" size={64} />  (remember to import '@glimo/glim/glim.css')
//
// Every gesture is data: eyes, colour and signal only change when the agent's state
// changes. Blinking, breathing and looking around are neutral signs of life and never
// alter the shape that carries the state.

import { type GlimState, type Locale, STATE_LABEL } from '@glimo/spec';
import {
  type CSSProperties,
  type ReactNode,
  type Ref,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { life, motionPaused } from './life.js';
import { PERSON_SHIRT, Person } from './person.js';
import { Props } from './props.js';
import type { Reaction } from './reactions.js';
import { rhythmFor } from './seed.js';
import { type GlimTask, showsTask } from './tasks.js';

export type EyeKind = 'dot' | 'line' | 'focus' | 'big' | 'happy' | 'x' | 'droop';

export const EYES: Record<GlimState, EyeKind> = {
  idle: 'dot',
  thinking: 'dot',
  working: 'focus',
  waiting: 'big',
  blocked: 'x',
  done: 'happy',
  tired: 'droop',
  sleeping: 'line',
};

/**
 * Which character carries the face. Every avatar keeps the same eyes, colour and signal for
 * each state; its own shape tells what it stands for.
 *   · glim: the original glim.
 *   · star: drive. The one that pushes work forward (sales, follow-ups).
 *   · lighthouse: watch. Keeps an eye out (tender radar, monitoring); its beam sweeps, fast
 *     when it works, slow when idle, and goes dark when it is blocked or asleep.
 *   · person: someone on your team who covers for you (calendar, personal errands). Drawn
 *     piece by piece (person.tsx) so every piece moves: irises follow the pointer, lids
 *     blink, the head tilts on its own, brows and mouth change with the state. Skin keeps
 *     its tone; the state colour goes on the T-shirt.
 */
export type Avatar = 'glim' | 'star' | 'lighthouse' | 'person';

export const AVATARS: readonly Avatar[] = ['glim', 'star', 'lighthouse', 'person'];

export interface GlimProps {
  state: GlimState;
  /** Character that carries the face. Default "glim". */
  avatar?: Avatar;
  /**
   * A one-off gesture for something that just happened (see reactions.ts). It plays when
   * `id` changes, so pass a new id for each event. Ignored while motion is off.
   */
  reaction?: { kind: Reaction; id: string | number };
  /**
   * What the agent is doing right now (see tasks.ts), shown as a gesture while it thinks or
   * works: pencil and paper, a magnifier, a hand on the chin. Ignored in any other state.
   */
  task?: GlimTask | null;
  /** Side of the square in px. Default 64. */
  size?: number;
  /** Body colour. Defaults to the state colour. */
  body?: string;
  /** Eye colour. */
  eye?: string;
  /** Shows the state signal (!, zz, check…). Hidden below 32 px. */
  badge?: boolean;
  /** Blinks, breathes, looks around and reacts to touch. Default true. */
  alive?: boolean;
  /** Stable seed for this glim's rhythm (usually the agent id). */
  seed?: string;
  /** Accessible name. Defaults to "Glim: <state>". Pass "" when the text next to it already says it. */
  alt?: string;
  /** Language of the default accessible name. */
  locale?: Locale;
  className?: string;
  style?: CSSProperties;
}

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Below this size a prop is a smudge: the eyes and the signal say it alone. */
const PROPS_MIN = 48;
const SWAP_MS = 240;
const POP_MS = 700;
const SPRING =
  'linear(0, 0.027 2.1%, 0.097 4.3%, 0.237 7.1%, 0.741 15.7%, 0.913 19.3%, 1.039 22.9%, 1.119 26.4%, 1.157 30%, 1.16 34.3%, 1.106 41.4%, 1.007 52.9%, 0.976 61.4%, 0.988 77.1%, 1.004 99.3%, 1)';

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function animate(
  element: Element | null,
  keyframes: Keyframe[],
  options: KeyframeAnimationOptions,
): void {
  if (!element || typeof element.animate !== 'function') return;
  try {
    element.animate(keyframes, options);
  } catch {
    // Older engines without linear() easing: play it with a standard curve instead.
    element.animate(keyframes, { ...options, easing: 'ease-out' });
  }
}

/**
 * Reaction gestures, played on .glim__actor with the Web Animations API. While one plays it
 * takes over the actor's translate, scale and rotate; the state motion resumes after.
 * Squash and stretch keep the volume (scaleX × scaleY close to 1).
 */
const REACTION_MOTION: Record<Reaction, { frames: Keyframe[]; duration: number; delay?: number }> =
  {
    nod: {
      frames: [
        { translate: '0 0', scale: '1 1' },
        { translate: '0 0.03em', scale: '1.04 0.95', offset: 0.3 },
        { translate: '0 -0.01em', scale: '0.99 1.02', offset: 0.65 },
        { translate: '0 0', scale: '1 1' },
      ],
      duration: 420,
    },
    cheer: {
      frames: [
        { translate: '0 0', scale: '1 1' },
        { translate: '0 0', scale: '1.1 0.88', offset: 0.15 },
        { translate: '0 -0.2em', scale: '0.94 1.08', offset: 0.45 },
        { translate: '0 0', scale: '1.08 0.92', offset: 0.75 },
        { translate: '0 0', scale: '1 1' },
      ],
      duration: 720,
    },
    talk: {
      frames: [
        { translate: '0 0', scale: '1 1' },
        { translate: '0 -0.025em', scale: '0.98 1.03', offset: 0.25 },
        { translate: '0 0', scale: '1.01 0.99', offset: 0.5 },
        { translate: '0 -0.018em', scale: '0.99 1.02', offset: 0.75 },
        { translate: '0 0', scale: '1 1' },
      ],
      duration: 520,
    },
    tool: {
      frames: [
        { translate: '0 0', rotate: '0deg' },
        { translate: '-0.025em 0', rotate: '-7deg', offset: 0.35 },
        { translate: '0.01em 0', rotate: '3deg', offset: 0.7 },
        { translate: '0 0', rotate: '0deg' },
      ],
      duration: 560,
    },
    relief: {
      frames: [
        { rotate: '0deg', scale: '1 1' },
        { rotate: '5deg', scale: '1 1', offset: 0.15 },
        { rotate: '-4deg', scale: '1 1', offset: 0.3 },
        { rotate: '3deg', scale: '1 1', offset: 0.45 },
        { rotate: '-1deg', scale: '1 1', offset: 0.6 },
        { rotate: '0deg', scale: '1.03 0.97', offset: 0.8 },
        { rotate: '0deg', scale: '1 1' },
      ],
      duration: 820,
      // Relief arrives with a state change: wait for the body to land in the new state first.
      delay: SWAP_MS * 0.45 + POP_MS,
    },
  };

/** Avatar touches on top of the shared gesture: each character reacts in its own way. */
function playAvatarReaction(root: HTMLElement, avatar: Avatar, kind: Reaction): void {
  const ground = root.querySelector('.glim__ground');
  if (kind === 'cheer') {
    // The shadow stays on the floor and shrinks while the body is in the air.
    animate(
      ground,
      [
        { scale: '1 1', opacity: 1 },
        { scale: '1.08 1', opacity: 1, offset: 0.15 },
        { scale: '0.65 0.8', opacity: 0.4, offset: 0.45 },
        { scale: '1.1 1', opacity: 1, offset: 0.75 },
        { scale: '1 1', opacity: 1 },
      ],
      { duration: REACTION_MOTION.cheer.duration },
    );
  }
  if (avatar === 'lighthouse' && kind === 'cheer') {
    // The lamp flashes once: seen it.
    animate(
      root.querySelector('.glim__lamp'),
      [
        { scale: '1', opacity: 1 },
        { scale: '1.6', opacity: 1 },
        { scale: '1', opacity: 1 },
      ],
      { duration: 520, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
    );
  }
  if (avatar === 'star' && kind === 'cheer') {
    // The star turns one point ahead: same pose at the end, so nothing snaps.
    animate(root.querySelector('.glim__shape'), [{ rotate: '0deg' }, { rotate: '72deg' }], {
      duration: 640,
      easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
    });
  }
}

export function Glim({
  state,
  avatar = 'glim',
  reaction,
  task,
  size = 64,
  body,
  eye,
  badge = true,
  alive = true,
  seed,
  alt,
  locale = 'en',
  className,
  style,
}: GlimProps) {
  const id = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const actorRef = useRef<HTMLSpanElement>(null);
  const faceRef = useRef<HTMLSpanElement>(null);
  // Held in state, not a ref: when the person's eyes remount, the engine follows the new ones.
  const [gaze, gazeRef] = useState<SVGGElement | null>(null);

  // `shown` trails `state` by a blink: the eyes close, change shape, and open again.
  const [shown, setShown] = useState(state);
  const [fade, setFade] = useState<{ from: GlimState; key: number } | null>(null);

  useEffect(() => {
    if (state === shown) return;
    if (!alive || prefersReducedMotion() || motionPaused()) {
      setShown(state);
      return;
    }
    const root = rootRef.current;
    // The eyes close, change shape while closed, and open again.
    animate(
      faceRef.current,
      [
        { scale: '1 1' },
        { scale: '1.04 0.06', offset: 0.42 },
        { scale: '1.04 0.06', offset: 0.58 },
        { scale: '1 1' },
      ],
      { duration: SWAP_MS, easing: 'ease-in-out' },
    );
    const timer = setTimeout(() => {
      setFade((previous) => ({ from: shown, key: (previous?.key ?? 0) + 1 }));
      setShown(state);
      // Squash and stretch: the body lands into its new state.
      animate(
        actorRef.current,
        [{ scale: '1.12 0.88' }, { scale: '0.95 1.06', offset: 0.3 }, { scale: '1 1' }],
        { duration: POP_MS, easing: SPRING },
      );
      if (root) life().attention(root);
    }, SWAP_MS * 0.45);
    return () => clearTimeout(timer);
  }, [state, shown, alive]);

  // One-off reaction to something that just happened. Keyed on the event id, so the same
  // reaction twice in a row still plays twice, and a re-render never replays it.
  const reactionId = reaction?.id;
  const reactionKind = reaction?.kind;
  useEffect(() => {
    if (reactionId === undefined || !reactionKind) return;
    if (!alive || prefersReducedMotion() || motionPaused()) return;
    const root = rootRef.current;
    const motion = REACTION_MOTION[reactionKind];
    animate(actorRef.current, motion.frames, {
      duration: motion.duration,
      delay: motion.delay ?? 0,
      easing: 'ease-in-out',
    });
    if (root) {
      playAvatarReaction(root, avatar, reactionKind);
      // Big moments draw the neighbours' eyes, like the state change does.
      if (reactionKind === 'cheer' || reactionKind === 'relief') life().attention(root);
    }
  }, [reactionId, reactionKind, alive, avatar]);

  // Eyes follow the pointer and glance around (shared engine, see life.ts).
  // A person's gaze moves its irises (an SVG group); the engine only writes `translate`,
  // which SVG elements take the same way.
  useIsomorphicLayoutEffect(() => {
    const face = faceRef.current ?? (gaze as unknown as HTMLElement | null);
    if (!alive || !rootRef.current || !face) return;
    return life().register(rootRef.current, face);
  }, [alive, avatar, gaze]);

  const rhythm = rhythmFor(seed ?? id);
  const showBadge = badge && size >= 32;
  const vars: Record<string, string | number> = {
    fontSize: Math.max(16, size),
    '--glim-blink': `${rhythm.blink}s`,
    '--glim-blink-delay': `${rhythm.blinkDelay}s`,
    '--glim-breathe': `${rhythm.breathe}s`,
    '--glim-breathe-delay': `${rhythm.breatheDelay}s`,
  };
  if (body) vars['--glim-body'] = body;
  if (eye) vars['--glim-eye'] = eye;

  return (
    <span
      ref={rootRef}
      {...(alt === ''
        ? { 'aria-hidden': true }
        : { role: 'img', 'aria-label': alt ?? `Glim: ${STATE_LABEL[locale][shown]}` })}
      className={className ? `glim ${className}` : 'glim'}
      data-state={shown}
      data-task={task && showsTask(shown) ? task : undefined}
      data-avatar={avatar === 'glim' ? undefined : avatar}
      data-alive={alive ? '' : undefined}
      data-custom-body={body ? '' : undefined}
      data-blink={rhythm.doubleBlink ? 'double' : undefined}
      style={{ ...(vars as CSSProperties), ...style }}
    >
      {avatar !== 'glim' && <span className="glim__ground" aria-hidden="true" />}
      <span ref={actorRef} className="glim__actor">
        <span className="glim__body">
          {avatar !== 'glim' && (
            <Shape
              avatar={avatar}
              id={id}
              state={shown}
              task={task && showsTask(shown) ? task : null}
              gazeRef={gazeRef}
            />
          )}
          {avatar === 'star' && <span className="glim__spark" aria-hidden="true" />}
          {fade && !body && (
            <span key={fade.key} className="glim__fade" data-from={fade.from} aria-hidden="true">
              {avatar !== 'glim' && (
                <svg className="glim__shape" viewBox="0 0 100 100" aria-hidden="true">
                  <path className="glim__shape-fade" d={SHAPES[avatar]} />
                </svg>
              )}
            </span>
          )}
          {avatar !== 'person' && (
            <span ref={faceRef} className="glim__face" data-eyes={EYES[shown]}>
              <span className="glim__eye" />
              <span className="glim__eye" />
            </span>
          )}
        </span>
        {avatar !== 'person' && size >= PROPS_MIN && (
          <Props state={shown} task={task && showsTask(shown) ? task : null} />
        )}
        {showBadge && <Badge key={shown} state={shown} />}
      </span>
    </span>
  );
}

/**
 * The part of each avatar that wears the state colour, drawn in a 100 × 100 box,
 * bottom-aligned like the glim body. The colour cross-fade reuses it.
 */
const SHAPES: Record<Exclude<Avatar, 'glim'>, string> = {
  // Five rounded points: chubby enough to hold the eyes in its centre.
  star: 'M45.24 13.45Q50 5 54.76 13.45L63.01 28.09Q65.87 33.16 71.57 34.31L88.05 37.63Q97.55 39.55 90.99 46.69L79.62 59.06Q75.68 63.34 76.35 69.12L78.28 85.82Q79.39 95.45 70.57 91.42L55.29 84.42Q50 82 44.71 84.42L29.43 91.42Q20.61 95.45 21.72 85.82L23.65 69.12Q24.32 63.34 20.38 59.06L9.01 46.69Q2.45 39.55 11.95 37.63L28.43 34.31Q34.13 33.16 36.99 28.09Z',
  // The tower and its balcony; the lamp room and roof sit on top (Lighthouse).
  lighthouse:
    'M68 36L75.5 90Q76 96 70 96L30 96Q24 96 24.5 90L32 36ZM27 30.5H73Q76 30.5 76 33.5Q76 36.5 73 36.5H27Q24 36.5 24 33.5Q24 30.5 27 30.5Z',
  // The person's T-shirt: the state colour goes on the clothes, never on the skin.
  person: PERSON_SHIRT,
};

/**
 * A silhouette with the glim's shading: the outline in ink, covered by itself nudged up
 * and left, so a soft shade stays on the lower right edge.
 */
function Shaded({
  d,
  clip,
  fill,
  edge = 'glim__shape-edge',
}: {
  d: string;
  clip: string;
  fill: string;
  edge?: string;
}): ReactNode {
  return (
    <>
      <clipPath id={clip}>
        <path d={d} />
      </clipPath>
      <path className={edge} d={d} />
      <g clipPath={`url(#${clip})`}>
        <path className={fill} d={d} transform="translate(-4 -4)" />
      </g>
    </>
  );
}

/** The lighthouse around its tower: the beam behind, then stripes, lamp room and roof. */
function Lighthouse({ clip }: { clip: string }): ReactNode {
  return (
    <svg className="glim__shape" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id={`${clip}-beam`} cx="50" cy="23.5" r="50" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffcf4d" stopOpacity="0.95" />
          <stop offset="1" stopColor="#ffcf4d" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* Two beams, back to back, like a real lamp: the second one shows while it works. */}
      <path
        className="glim__beam glim__beam--back"
        d="M50 23.5L0 14Q-4 23.5 0 33Z"
        fill={`url(#${clip}-beam)`}
      />
      <path
        className="glim__beam"
        d="M50 23.5L100 14Q104 23.5 100 33Z"
        fill={`url(#${clip}-beam)`}
      />
      <Shaded d={SHAPES.lighthouse} clip={clip} fill="glim__shape-fill" />
      <g clipPath={`url(#${clip})`}>
        <rect className="glim__stripe" x="0" y="41.5" width="100" height="5.5" />
        <rect className="glim__stripe" x="0" y="80" width="100" height="6.5" />
      </g>
      <path className="glim__door" d="M44.5 96V89.5Q44.5 84.5 50 84.5Q55.5 84.5 55.5 89.5V96Z" />
      <rect className="glim__glass" x="38" y="17" width="24" height="13.5" rx="2" />
      <circle className="glim__halo" cx="50" cy="23.5" r="10" fill={`url(#${clip}-beam)`} />
      <circle className="glim__lamp" cx="50" cy="23.5" r="4.6" />
      <path className="glim__mullion" d="M44 17.5V30M56 17.5V30" />
      <path className="glim__roof" d="M35 18Q36 6.5 50 5Q64 6.5 65 18Z" />
      <circle className="glim__roof" cx="50" cy="4.5" r="2.2" />
    </svg>
  );
}

/** The avatar's body: its silhouette, or for a person, the whole figure. */
function Shape({
  avatar,
  id,
  state,
  task,
  gazeRef,
}: {
  avatar: Exclude<Avatar, 'glim'>;
  id: string;
  state: GlimState;
  task: GlimTask | null;
  gazeRef: Ref<SVGGElement>;
}): ReactNode {
  const clip = `glim-clip-${id.replace(/[^\w-]/g, '')}`;
  if (avatar === 'person') return <Person uid={clip} state={state} task={task} gazeRef={gazeRef} />;
  if (avatar === 'lighthouse') return <Lighthouse clip={clip} />;
  return (
    <svg className="glim__shape" viewBox="0 0 100 100" aria-hidden="true">
      <Shaded d={SHAPES[avatar]} clip={clip} fill="glim__shape-fill" />
    </svg>
  );
}

function Badge({ state }: { state: GlimState }): ReactNode {
  switch (state) {
    case 'waiting':
      return <span className="glim__badge glim__badge--bang" aria-hidden="true" />;
    case 'sleeping':
      return (
        <span className="glim__badge glim__badge--zz" aria-hidden="true">
          <span>z</span>
          <span>z</span>
        </span>
      );
    case 'thinking':
      return (
        <span className="glim__badge glim__badge--think" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
      );
    case 'working':
      return <span className="glim__badge glim__badge--ring" aria-hidden="true" />;
    case 'done':
      return (
        <span className="glim__badge glim__badge--check" aria-hidden="true">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="5 12.5 10 17 19 7" />
          </svg>
        </span>
      );
    case 'tired':
      return (
        <span className="glim__badge glim__badge--battery" aria-hidden="true">
          <span />
        </span>
      );
    default:
      return null;
  }
}

export default Glim;
