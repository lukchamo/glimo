// The turntable: the characters stand on a round stage that turns, the chosen one in front.
// Turning is a real choice (the app switches the character on your screen), so it moves
// only when you ask: a tap on a character or an arrow, the arrow keys, or a swipe.
// Positions come from one continuous angle, so going round never jumps: the one at the
// back slides to the other side instead of teleporting. Transitions, not keyframes, so a
// quick second turn picks up from wherever the first one is.

import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react';
import { CHARACTERS as AVATARS, type Character as Avatar } from '../lib/characters';
import { useCopy } from '../lib/i18n';
import { motionOff } from '../lib/motion';
import { Character } from './Character';
import { PASTIMES, type Pastime } from './RiveCharacter';

const STEP = 360 / AVATARS.length;
/** A swipe this long, or this fast (px per ms), turns the stage one step. */
const SWIPE_PX = 36;
const SWIPE_SPEED = 0.35;

/** Where a character stands for an angle (0 is in front): across, up, size and how lit. */
export function placeAt(angle: number): { x: number; y: number; scale: number; light: number } {
  const radians = (angle * Math.PI) / 180;
  const depth = Math.cos(radians); // 1 in front, -1 at the back
  const near = (depth + 1) / 2;
  return {
    x: Math.round(Math.sin(radians) * 112) || 0,
    y: Math.round(16 - (1 - near) * 50),
    scale: Math.round((0.5 + 0.5 * near) * 1000) / 1000,
    light: Math.round((0.35 + 0.65 * near) * 100) / 100,
  };
}

/** The turn that brings `target` to the front by the shortest way from `turn`. */
export function turnToward(turn: number, target: number): number {
  const count = AVATARS.length;
  const current = ((turn % count) + count) % count;
  let delta = target - current;
  if (delta > count / 2) delta -= count;
  if (delta < -count / 2) delta += count;
  return turn + delta;
}

export function Turntable({
  value,
  scale,
  onChange,
  stageEntering,
}: {
  value: Avatar;
  /** The size picked for the screen: the one in front shows it, a little. */
  scale: number;
  onChange: (avatar: Avatar) => void;
  stageEntering: boolean;
}) {
  const copy = useCopy();
  const [turn, setTurn] = useState(() => Math.max(0, AVATARS.indexOf(value)));
  const [direction, setDirection] = useState<'next' | 'previous' | undefined>();
  const swipe = useRef<{ x: number; at: number; id: number } | null>(null);
  const [reactions, setReactions] = useState<
    Partial<Record<Avatar, { kind: Pastime; id: number }>>
  >({});
  const lastStarted = useRef(0);
  const lastPastime = useRef<Partial<Record<Avatar, Pastime>>>({});
  const count = AVATARS.length;
  const front = (((turn % count) + count) % count) as number;
  const chosen = AVATARS[front] ?? 'glim';

  useEffect(() => {
    if (motionOff()) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let stopped = false;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const stopIfNeeded = () => {
      if (!motionOff()) return;
      stopped = true;
      timers.forEach(clearTimeout);
    };
    const observer = new MutationObserver(stopIfNeeded);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-glim-motion'],
    });
    media.addEventListener('change', stopIfNeeded);
    for (const avatar of AVATARS) {
      const schedule = (delay: number) => {
        if (stopped) return;
        const timer = setTimeout(() => {
          if (stopped) return;
          const wait = Math.max(0, 1500 - (Date.now() - lastStarted.current));
          if (wait) {
            schedule(wait);
            return;
          }
          const options = PASTIMES.filter((kind) => kind !== lastPastime.current[avatar]);
          const kind = options[Math.floor(Math.random() * options.length)];
          if (!kind) return;
          lastPastime.current[avatar] = kind;
          lastStarted.current = Date.now();
          setReactions((current) => ({ ...current, [avatar]: { kind, id: Date.now() } }));
          schedule(9000 + Math.random() * 11000);
        }, delay);
        timers.push(timer);
      };
      schedule(2000 + Math.random() * 6000);
    }
    return () => {
      stopped = true;
      timers.forEach(clearTimeout);
      observer.disconnect();
      media.removeEventListener('change', stopIfNeeded);
    };
  }, []);

  const go = (next: number) => {
    setDirection(next >= turn ? 'next' : 'previous');
    setTurn(next);
    const avatar = AVATARS[((next % count) + count) % count];
    if (avatar) onChange(avatar);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight') go(turn + 1);
    else if (event.key === 'ArrowLeft') go(turn - 1);
    else return;
    event.preventDefault();
  };

  // Swipe to turn: the first finger only, decided on release by distance or speed.
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (swipe.current || event.button !== 0) return;
    swipe.current = { x: event.clientX, at: event.timeStamp, id: event.pointerId };
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const start = swipe.current;
    if (!start || start.id !== event.pointerId) return;
    swipe.current = null;
    const dx = event.clientX - start.x;
    const speed = Math.abs(dx) / Math.max(1, event.timeStamp - start.at);
    if (Math.abs(dx) >= SWIPE_PX || (Math.abs(dx) > 8 && speed > SWIPE_SPEED)) {
      go(dx < 0 ? turn + 1 : turn - 1);
    }
  };

  // The one in front grows a little with the size picked, so the choice shows here too.
  const sizeHint = 0.82 + (scale - 0.75) * 0.32;

  return (
    <div className="turntable glim-on-dark" data-entering={stageEntering || undefined}>
      <div
        className="turntable__stage"
        role="group"
        aria-roledescription={copy.desk.turntable}
        aria-label={copy.desk.character}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          swipe.current = null;
        }}
      >
        <div className="turntable__orbit">
          <div
            className="turntable__disc"
            aria-hidden="true"
            style={{ transform: `scale(1, 0.3) rotate(${-turn * STEP}deg)` }}
          >
            <span className="turntable__rim" />
          </div>
          {AVATARS.map((avatar, index) => {
            const place = placeAt((index - turn) * STEP);
            const inFront = avatar === chosen;
            const grow = inFront ? place.scale * sizeHint : place.scale;
            return (
              <button
                key={avatar}
                type="button"
                className="turntable__seat"
                aria-pressed={inFront}
                aria-label={copy.float.avatars[avatar]}
                tabIndex={inFront ? 0 : -1}
                onClick={() => (inFront ? undefined : go(turnToward(turn, index)))}
                style={{
                  transform: `translate(${place.x}px, ${place.y}px) scale(${grow})`,
                  opacity: place.light,
                  zIndex: Math.round(place.scale * 100),
                }}
              >
                <span
                  className="turntable__pose"
                  data-front={inFront || undefined}
                  data-avatar={avatar}
                  data-entering={stageEntering || undefined}
                >
                  <Character
                    avatar={avatar}
                    state="idle"
                    size={120}
                    seed={avatar}
                    reaction={reactions[avatar]}
                  />
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="turntable__caption" data-turn={direction}>
        <button
          type="button"
          className="turntable__arrow"
          aria-label={copy.desk.previous}
          onClick={() => go(turn - 1)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M14.5 6L8.5 12L14.5 18" />
          </svg>
        </button>
        <p className="turntable__name" aria-live="polite">
          <span key={chosen} className="turntable__name-word">
            {copy.float.avatars[chosen]}
          </span>
          <span key={`${chosen}-about`} className="turntable__about">
            {copy.desk.about[chosen]}
          </span>
        </p>
        <button
          type="button"
          className="turntable__arrow"
          aria-label={copy.desk.next}
          onClick={() => go(turn + 1)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9.5 6L15.5 12L9.5 18" />
          </svg>
        </button>
      </div>
    </div>
  );
}
