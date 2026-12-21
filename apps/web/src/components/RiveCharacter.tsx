// The Rive trial: a character drawn and animated by the Rive engine instead of SVG and CSS.
// Its state machine reads three numbers, `state`, `task` and `reaction` (apps/web/rive/README.md). The engine runs
// from this site only: the wasm is bundled, never fetched from a CDN.

import type { GlimTask, Reaction } from '@glimo/glim';
import type { GlimState } from '@glimo/spec';
import { Fit, Layout, Rive, RuntimeLoader } from '@rive-app/canvas-lite';
import wasmUrl from '@rive-app/canvas-lite/rive.wasm?url';
import { useEffect, useRef, useState } from 'react';
import type { RiveArt } from '../lib/characters';
import { motionOff } from '../lib/motion';

RuntimeLoader.setWasmUrl(wasmUrl);
RuntimeLoader.setWasmFallbackUrl(null);

/** The order of the moods, tasks and reactions in the Rive file (apps/web/rive/build-buddy.mjs). */
const MOODS: readonly GlimState[] = [
  'idle',
  'working',
  'waiting',
  'thinking',
  'blocked',
  'done',
  'tired',
  'sleeping',
];
const TASKS: readonly (GlimTask | null)[] = [null, 'think', 'write', 'search', 'code', 'call'];
/** What it does now and then while it rests (apps/web/rive/pastimes.mjs): only Rive draws them. */
export type Pastime = 'stretch' | 'look' | 'yawn';
export const PASTIMES: readonly Pastime[] = ['stretch', 'look', 'yawn'];
const REACTIONS: readonly (Reaction | Pastime | null)[] = [
  null,
  'nod',
  'cheer',
  'talk',
  'tool',
  'relief',
  ...PASTIMES,
];
/** A reaction plays once: the number goes back to 0 after this long, ready for the next one. */
const REACTION_RESET_MS = 250;

export const moodOf = (state: GlimState): number => Math.max(0, MOODS.indexOf(state));
export const taskIndex = (task: GlimTask | null | undefined): number =>
  Math.max(0, TASKS.indexOf(task ?? null));
export const reactionIndex = (reaction: Reaction | Pastime | null | undefined): number =>
  Math.max(0, REACTIONS.indexOf(reaction ?? null));

const writeTo = (player: Rive | null, name: string, value: number) => {
  const field = player?.viewModelInstance?.number(name);
  if (field) field.value = value;
};

/**
 * In the desktop app, a character that starts in the first seconds after the app opens can
 * draw solid black for a while (the cause is not known yet: it is not the graphics card, and
 * the window is already shown). So the canvas stays hidden until it really holds the
 * character, and meanwhile the still drawing sits in its place. A few times after it loads,
 * and when the window changes size, the canvas is reset, drawn again and checked.
 * The black goes away with about three seconds of playing, not of waiting: a character that
 * should be still plays too, unseen, until the canvas holds it. And the moments below count
 * only while the window paints (a covered one does not): the watch ends at the last of them.
 */
const SETTLE_MS = [150, 600, 1500, 3000, 5000, 8000, 15000, 30000] as const;
/** The most a frame adds to the watch: the long gap of a window that was covered is no play. */
const FRAME_MAX_MS = 1000;
const DRAWING_SURFACE_OVERSAMPLE = 2;
const DRAWING_SURFACE_MAX_SIDE = 512;

/** The ratio Rive needs to draw the untransformed canvas size, with enough pixels for scaling. */
export const drawingSurfaceRatio = (
  layoutWidth: number,
  rectWidth: number,
  rectHeight: number,
  devicePixelRatio: number,
): number => {
  const oversampledRatio =
    devicePixelRatio * DRAWING_SURFACE_OVERSAMPLE * (layoutWidth / rectWidth);
  const capRatio = DRAWING_SURFACE_MAX_SIDE / Math.max(rectWidth, rectHeight);
  return Math.min(
    oversampledRatio,
    Math.max(capRatio, devicePixelRatio * (layoutWidth / rectWidth)),
  );
};

const resizeDrawingSurface = (player: Rive, element: HTMLCanvasElement) => {
  const rect = element.getBoundingClientRect();
  player.resizeDrawingSurfaceToCanvas(
    drawingSurfaceRatio(element.clientWidth, rect.width, rect.height, window.devicePixelRatio || 1),
  );
};

const repaint = (player: Rive, element: HTMLCanvasElement) => {
  // biome-ignore lint/correctness/noSelfAssign: assigning the width resets the canvas buffer.
  element.width = element.width;
  resizeDrawingSurface(player, element);
  player.drawFrame();
};

/** Does the canvas hold the character: mostly see-through, some colour, not a black block? */
const holdsCharacter = (element: HTMLCanvasElement): boolean => {
  const context = element.getContext('2d');
  if (!context || element.width === 0) return false;
  const { data } = context.getImageData(0, 0, element.width, element.height);
  const total = data.length / 4;
  let clear = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] === 0) clear++;
  return clear > total * 0.3 && clear < total * 0.98;
};

/**
 * Still (reduced motion, or a side seat of the turntable), the player is paused, so a new
 * state would never be drawn. It plays just long enough to reach the new pose and signal
 * (the state machine blends for 250 ms, build-buddy.mjs), then stops again.
 */
const STILL_PLAY_MS = 300;
const showStill = (player: Rive | null, stopping: { current?: ReturnType<typeof setTimeout> }) => {
  if (!player) return;
  clearTimeout(stopping.current);
  player.play();
  stopping.current = setTimeout(() => player.pause(), STILL_PLAY_MS);
};

export function RiveCharacter({
  art,
  state,
  task,
  reaction,
  size,
  alive = true,
  label,
}: {
  /** Which character: its file and still drawing. Fixed for the life of the component. */
  art: RiveArt;
  state: GlimState;
  task?: GlimTask | null;
  /** A new id plays the reaction again. */
  reaction?: { kind: Reaction | Pastime; id: number };
  size: number;
  alive?: boolean;
  label?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const rive = useRef<Rive | null>(null);
  const mood = moodOf(state);
  const work = taskIndex(task);
  const [ready, setReady] = useState(false);
  const now = useRef({ mood, work, alive });
  now.current = { mood, work, alive };
  const stopping = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** The canvas held the character (or had its chances): from then on it can be paused. */
  const held = useRef(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: one file per component (Character keys it).
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    // Read back now and then (holdsCharacter): cheaper kept on the processor.
    element.getContext('2d', { willReadFrequently: true });
    let loaded = false;
    let frame = 0;
    const player = new Rive({
      src: art.src,
      canvas: element,
      autoplay: true,
      autoBind: true,
      stateMachines: 'Glimo',
      layout: new Layout({ fit: Fit.Contain }),
      onLoad: () => {
        loaded = true;
        watch();
        resizeDrawingSurface(player, element);
        writeTo(player, 'state', now.current.mood);
        writeTo(player, 'task', now.current.work);
      },
    });
    rive.current = player;
    // Still (a side seat of the turntable, or reduced motion): only the pose of its state.
    const release = () => {
      if (held.current) return;
      held.current = true;
      if (!now.current.alive || motionOff()) showStill(player, stopping);
    };
    const settle = () => {
      if (!loaded) return;
      if (!holdsCharacter(element)) repaint(player, element);
      // Checked on the next frame, once the player has drawn again. Once it has held the
      // character it stays shown, and the still drawing is gone for good: the two together
      // look like one character with four arms.
      requestAnimationFrame(() => {
        if (rive.current !== player || !holdsCharacter(element)) return;
        setReady(true);
        release();
      });
    };
    const watch = () => {
      let painted = 0;
      let next = 0;
      let last = performance.now();
      const step = (time: number) => {
        painted += Math.min(Math.max(0, time - last), FRAME_MAX_MS);
        last = time;
        if (painted >= (SETTLE_MS[next] ?? 0)) {
          settle();
          next++;
        }
        if (next < SETTLE_MS.length) frame = requestAnimationFrame(step);
        // It never held it: no more playing for nobody.
        else frame = requestAnimationFrame(release);
      };
      frame = requestAnimationFrame(step);
    };
    window.addEventListener('resize', settle);
    // Sharp at any size: when it takes more (or fewer) screen pixels, from the size picked in
    // the desktop app or the screen's own scale, the drawing surface follows. Otherwise the
    // first bitmap is stretched and blurs. The observer only reports changes: no loop.
    const sharp = new ResizeObserver(() => {
      if (!loaded) return;
      resizeDrawingSurface(player, element);
    });
    try {
      sharp.observe(element, { box: 'device-pixel-content-box' });
    } catch {
      sharp.observe(element);
    }
    return () => {
      sharp.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(stopping.current);
      window.removeEventListener('resize', settle);
      rive.current = null;
      held.current = false;
      player.cleanup();
    };
  }, []);
  useEffect(() => {
    writeTo(rive.current, 'state', mood);
    if (held.current && (!now.current.alive || motionOff())) showStill(rive.current, stopping);
  }, [mood]);
  useEffect(() => {
    writeTo(rive.current, 'task', work);
    if (held.current && (!now.current.alive || motionOff())) showStill(rive.current, stopping);
  }, [work]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new reaction id plays it again.
  useEffect(() => {
    // A reaction is only motion: still, there is nothing to show.
    if (!reaction || !now.current.alive || motionOff()) return;
    writeTo(rive.current, 'reaction', reactionIndex(reaction.kind));
    const timer = setTimeout(() => writeTo(rive.current, 'reaction', 0), REACTION_RESET_MS);
    return () => clearTimeout(timer);
  }, [reaction?.id]);

  useEffect(() => {
    const player = rive.current;
    if (!player || !held.current) return;
    clearTimeout(stopping.current);
    if (alive && !motionOff()) player.play();
    else player.pause();
  }, [alive]);

  return (
    <span
      className="rive-character"
      data-ready={ready ? '' : undefined}
      style={{ width: size, height: size }}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {!ready && (
        <img
          className="rive-character__still"
          src={art.still}
          alt=""
          draggable={false}
          style={{
            left: `${art.box.left}%`,
            top: `${art.box.top}%`,
            width: `${art.box.width}%`,
            height: `${art.box.height}%`,
          }}
        />
      )}
      <canvas
        ref={canvas}
        width={size * 2}
        height={size * 2}
        style={{ width: size, height: size }}
      />
    </span>
  );
}
