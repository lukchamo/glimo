// The floating glim, alone: used by the desktop app (/v/:id?float) and by the vitrina's
// floating window. It tells you the news in a bubble (done, or it needs you) with the
// agent's own words, and you can poke it, or pick it up and drop it somewhere else. It hangs
// from the point you hold and swings with your hand (lib/swing.ts): fling it hard and it goes
// over the top; let go after that and it comes down dizzy for a moment.
// On the desktop, when you are away from your AI, it calls you itself: it comes to the
// front, hops to get your attention every few seconds, and the bubble waits for you.

import { type Reaction, reactionBetween, taskFromStatus } from '@glimo/glim';
import type { GlimoStatus } from '@glimo/spec';
import { type PointerEvent, useEffect, useRef, useState } from 'react';
import type { Character as Pick } from '../lib/characters';
import { TOOL_GESTURE_GAP_MS } from '../lib/gestureTiming';
import { useCopy, useLocale } from '../lib/i18n';
import { motionOff } from '../lib/motion';
import { createSwing } from '../lib/swing';

export { TOOL_GESTURE_GAP_MS } from '../lib/gestureTiming';

import {
  shouldWarnUsage,
  type Usage,
  usageLeft,
  usageRenewal,
  usageStaysVisible,
} from '../lib/usage';
import { useSettled } from '../lib/useSettled';
import { Character } from './Character';
import { PASTIMES, type Pastime } from './RiveCharacter';
import { UsageBattery } from './UsageBattery';

/** What the desktop app adds to the page (apps/desktop/src/preload.cts). Absent in a browser. */
interface DesktopBridge {
  dragStart(): void;
  dragMove(): void;
  dragEnd(): void;
  /**
   * Tell the app there is news. If the person is away from their AI, the app brings the
   * character to the front and answers true. Missing in older versions of the app.
   */
  announce?(): Promise<boolean>;
  /** Called once when you come back to your AI while the character calls you. Returns an unsubscribe. */
  onBack?(listener: () => void): () => void;
  /** Another character was picked in the app. Returns an unsubscribe. */
  onAvatar?(listener: (avatar: string) => void): () => void;
  /** Take a little walk; the app answers how many pixels (negative is left), 0 to stay. */
  stroll?(): Promise<number>;
  /** Codex usage from local session files; older desktop apps do not provide it. */
  usage?(): Promise<Usage | null>;
  /** Whether the mouse is over the character or its bubble: only then the window takes clicks. */
  solid?(on: boolean): void;
}

declare global {
  interface Window {
    glimoDesktop?: DesktopBridge;
  }
}

/** `stay`: you were away, so the character calls you and the bubble waits for the next status. */
type News = {
  kind: 'done' | 'waiting' | 'tired' | 'usage' | 'background';
  text: string;
  id: string;
  stay: boolean;
};

/** How long "done" stays in the bubble; "it needs you" stays until it no longer does. */
const DONE_BUBBLE_MS = 8000;
/** A press that moves less than this is a poke, not a drag. */
const DRAG_SLOP = 4;
const LAND_MS = 360;
/** As long as the dizzy sway lasts (site.css, float-dizzy). */
const DIZZY_MS = 2400;
/** Its centre of mass, as a share of its box: the body sits low in it. */
const CENTER = { x: 0.5, y: 0.62 } as const;
/** While nothing is going on, something to do (a walk or a pastime) every half a minute or so. */
const STROLL_EVERY_MS = [25_000, 60_000] as const;
/** As long as the app takes to move the window (apps/desktop/src/stroll.ts). */
const STROLL_MS = 1500;

const isNews = (state: string): state is 'done' | 'waiting' | 'tired' =>
  state === 'done' || state === 'waiting' || state === 'tired';

export function pickFloatFallback(variants: readonly string[], newsId: string): string {
  if (variants.length === 0) return '';
  let hash = 0;
  for (const char of newsId) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return variants[Math.abs(hash) % variants.length] ?? '';
}

/**
 * The gesture a new status earns besides the news (which has its own): "relief" when it got
 * unstuck, "tool" when it picked up a new kind of tool and the last one was long enough ago.
 */
export function quietGesture(
  before: GlimoStatus | undefined,
  now: GlimoStatus,
  sinceLastTool: number,
): 'tool' | 'relief' | null {
  const kind = reactionBetween(before, now);
  if (kind === 'relief') return kind;
  if (kind === 'tool' && sinceLastTool >= TOOL_GESTURE_GAP_MS) return kind;
  return null;
}

export function FloatStage({
  agent,
  avatar,
  size,
  who,
}: {
  agent: GlimoStatus | undefined;
  avatar: Pick;
  size: number;
  /** Whose character this is, when each AI has its own: the bubble says who is talking. */
  who?: string;
}) {
  const copy = useCopy();
  const locale = useLocale();
  const shown = useSettled(agent);
  const [news, setNews] = useState<News | null>(null);
  const [reaction, setReaction] = useState<{ kind: Reaction | Pastime; id: number } | null>(null);
  const [hold, setHold] = useState<'drag' | 'fall' | 'land' | 'dizzy' | null>(null);
  const [walk, setWalk] = useState<{ side: 'left' | 'right'; id: number } | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [usageWarning, setUsageWarning] = useState<Usage | null>(null);
  const [usageHover, setUsageHover] = useState(false);
  const [usageFocus, setUsageFocus] = useState(false);
  const previous = useRef<GlimoStatus | undefined>(undefined);
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const body = useRef<HTMLButtonElement>(null);
  // The swing while you hold it and while it stands up again: one frame at a time, and only
  // then. It stops as soon as it is upright and still.
  const motion = useRef<{
    swing: ReturnType<typeof createSwing>;
    hand: { x: number; y: number };
    held: boolean;
    last: number;
    frame: number;
    /** The size picked in the desktop app (a CSS zoom): screen pixels over page pixels. */
    zoom: number;
  } | null>(null);
  useEffect(() => () => cancelAnimationFrame(motion.current?.frame ?? 0), []);
  const dragged = useRef(false);

  const react = (kind: Reaction) => setReaction({ kind, id: Date.now() });

  // Woken by news after a long doze: a little nod, as if it heard you.
  const slept = useRef(false);
  useEffect(() => {
    if (shown === 'sleeping') slept.current = true;
    else if (shown && slept.current) {
      slept.current = false;
      setReaction({ kind: 'nod', id: Date.now() });
    }
  }, [shown]);

  // News is a change into done, waiting or tired (out of usage). The first status the page
  // sees is not news: opening the window should not announce something that happened an hour
  // ago. Being out of usage is the exception: it is still true, so it always says so.
  // The effect runs once per new status (`key`) and reads the rest from `latest`.
  const lastTool = useRef(Number.NEGATIVE_INFINITY);
  const latest = useRef({ agent, copy });
  latest.current = { agent, copy };
  const key = agent ? `${agent.agent.id}|${agent.state}|${agent.updatedAt}` : '';
  const usageActive = usageHover || usageFocus;
  const codex = who?.toLowerCase() === 'codex';
  const requestUsage = typeof window === 'undefined' ? undefined : window.glimoDesktop?.usage;
  // A status change and entering or focusing the character each trigger one fresh reading.
  // biome-ignore lint/correctness/useExhaustiveDependencies: these are intentional refresh triggers.
  useEffect(() => {
    if (!codex || !requestUsage) {
      setUsage(null);
      return;
    }
    let current = true;
    requestUsage().then(
      (reading) => {
        if (!current) return;
        const valid =
          reading && reading.resetsAt > Date.now() && reading.used >= 0 && reading.used <= 100
            ? reading
            : null;
        setUsage(valid);
        if (!valid) return;
        let storage: Storage | undefined;
        try {
          storage = window.localStorage;
        } catch {
          /* blocked storage: still warn this run */
        }
        // At 100% the app makes it tired, and that already says it.
        if (valid.used < 100 && shouldWarnUsage(valid, storage)) setUsageWarning(valid);
      },
      () => {
        if (current) setUsage(null);
      },
    );
    return () => {
      current = false;
    };
  }, [codex, key, usageActive, requestUsage]);

  useEffect(() => {
    if (!usage) return;
    let timer: ReturnType<typeof setTimeout>;
    const expire = () => {
      const remaining = usage.resetsAt - Date.now();
      if (remaining <= 0) setUsage(null);
      else timer = setTimeout(expire, Math.min(remaining, 2_147_000_000));
    };
    timer = setTimeout(expire, Math.min(usage.resetsAt - Date.now(), 2_147_000_000));
    return () => clearTimeout(timer);
  }, [usage]);

  useEffect(() => {
    if (!usageWarning || news) return;
    const when = usageRenewal(usageWarning.resetsAt, locale);
    setNews({
      kind: 'usage',
      text: copy.float.usageWarning(100 - usageLeft(usageWarning), when),
      id: `usage-${usageWarning.resetsAt}`,
      stay: false,
    });
    setUsageWarning(null);
  }, [usageWarning, news, locale, copy]);
  useEffect(() => {
    const { agent: now, copy: text } = latest.current;
    const before = previous.current;
    previous.current = now;
    // Getting unstuck, or picking up a new kind of tool: a gesture on top, as in the room.
    // News brings its own (cheer, talk) and wins.
    const gesture = now ? quietGesture(before, now, Date.now() - lastTool.current) : null;
    const playGesture = () => {
      if (!gesture) return;
      if (gesture === 'tool') lastTool.current = Date.now();
      setReaction({ kind: gesture, id: Date.now() });
    };
    // Its turn is over but something still runs: it says so once, and does not call you.
    if (now?.reason === 'background' && now.say) {
      if (before && before.reason !== 'background') {
        setNews({ kind: 'background', text: now.say, id: key, stay: false });
      }
      return playGesture();
    }
    if (!now || !isNews(now.state)) {
      // The usage warning is not about this status: it keeps its few seconds.
      setNews((shown) => (shown?.kind === 'usage' ? shown : null));
      return playGesture();
    }
    const kind = now.state;
    const same = before && before.agent.id === now.agent.id && before.state === kind;
    if (same || (!before && kind !== 'tired')) return playGesture();
    const fallback = {
      done: text.float.variants.done,
      waiting: text.float.variants.needsYou,
      tired: text.float.variants.outOfUsage,
    };
    const fallbackVariants = fallback[kind];
    const fallbackText = pickFloatFallback(fallbackVariants, key);
    const said = now.say || fallbackText;
    setNews({ kind, text: said, id: key, stay: false });
    // Out of usage: it tells you, but it does not cheer, talk or call you. Nothing to do now.
    if (kind === 'tired') return;
    setReaction({ kind: kind === 'done' ? 'cheer' : 'talk', id: Date.now() });
    const announce = window.glimoDesktop?.announce;
    if (!announce) return;
    let current = true;
    announce().then(
      (away) => current && away && setNews({ kind, text: said, id: key, stay: true }),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [key]);

  // You came back to your AI: it stops calling. The bubble stays as it would have if you
  // had been there ("done" fades after a while, "it needs you" waits for the next status).
  const calling = news?.stay === true;
  useEffect(() => {
    const onBack = window.glimoDesktop?.onBack;
    if (!calling || !onBack) return;
    return onBack(() => setNews((now) => (now?.stay ? { ...now, stay: false } : now)));
  }, [calling]);

  useEffect(() => {
    if (!news || news.stay || (news.kind !== 'done' && news.kind !== 'usage')) return;
    const timer = setTimeout(
      () => setNews((current) => (current?.id === news.id ? null : current)),
      DONE_BUBBLE_MS,
    );
    return () => clearTimeout(timer);
  }, [news]);

  useEffect(() => {
    if (hold !== 'land' && hold !== 'dizzy') return;
    // Dizzy over while it is still turning upright: it keeps turning from where you held it.
    const timer = setTimeout(
      () => setHold(hold === 'dizzy' && motion.current ? 'fall' : null),
      hold === 'land' ? LAND_MS : DIZZY_MS,
    );
    return () => clearTimeout(timer);
  }, [hold]);

  // Now and then, while it has nothing to tell you, it does something: a few steps to one
  // side (only on the desktop, which can move its window) or a pastime: it stretches, looks
  // around or yawns. Never while you hold it, while it calls you, or if you prefer less motion.
  // Also while it only waits for something running in the background (the runner's reason).
  const free = (shown ?? agent?.state) === 'idle' || agent?.reason === 'background';
  const resting = agent !== undefined && free && !news?.stay && !hold;
  // biome-ignore lint/correctness/useExhaustiveDependencies: after a walk or a reaction, the next one is counted from then.
  useEffect(() => {
    const stroll = window.glimoDesktop?.stroll;
    if (!resting || walk || motionOff()) return;
    const [min, max] = STROLL_EVERY_MS;
    const timer = setTimeout(
      () => {
        const pick = Math.floor(Math.random() * (PASTIMES.length + (stroll ? 1 : 0)));
        const pastime = PASTIMES[pick];
        if (pastime) {
          setReaction({ kind: pastime, id: Date.now() });
          return;
        }
        stroll?.().then(
          (dx) => dx !== 0 && setWalk({ side: dx < 0 ? 'left' : 'right', id: Date.now() }),
          () => {},
        );
      },
      min + Math.random() * (max - min),
    );
    return () => clearTimeout(timer);
  }, [resting, walk, reaction]);

  useEffect(() => {
    if (!walk) return;
    const timer = setTimeout(() => setWalk(null), STROLL_MS);
    return () => clearTimeout(timer);
  }, [walk]);

  // Pick it up and drop it: only the desktop app can move its window.
  // In the app the window is bigger than the character (room to swing) and lets clicks
  // through to whatever is behind it, except over the character and its bubble.
  useEffect(() => {
    const solid = window.glimoDesktop?.solid;
    if (!solid) return;
    let over = false;
    const onMove = (event: MouseEvent) => {
      const now =
        event.target instanceof Element &&
        event.target.closest('.float__body, .float__bubble') !== null;
      if (now === over) return;
      over = now;
      solid(now);
    };
    // A touch or a pen sends no mouse move first: pointerover covers them.
    window.addEventListener('mousemove', onMove);
    window.addEventListener('pointerover', onMove);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('pointerover', onMove);
    };
  }, []);

  const desktop = typeof window !== 'undefined' ? window.glimoDesktop : undefined;
  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !desktop) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    // Measured on screen, used inside the zoomed stage: in the character's own pixels.
    const zoom = (event.currentTarget as { currentCSSZoom?: number }).currentCSSZoom ?? 1;
    const rect = event.currentTarget.getBoundingClientRect();
    const box = { width: rect.width / zoom, height: rect.height / zoom };
    const at = { x: (event.clientX - rect.left) / zoom, y: (event.clientY - rect.top) / zoom };
    // Where you hold it: it hangs and turns from that point, the only one with support.
    event.currentTarget.style.setProperty(
      '--float-grip',
      `${Math.round(at.x)}px ${Math.round(at.y)}px`,
    );
    press.current = { x: event.screenX, y: event.screenY, moved: false };
    cancelAnimationFrame(motion.current?.frame ?? 0);
    motion.current = motionOff()
      ? null
      : {
          swing: createSwing(at, { x: box.width * CENTER.x, y: box.height * CENTER.y }),
          hand: { x: event.screenX / zoom, y: event.screenY / zoom },
          held: true,
          last: 0,
          frame: 0,
          zoom,
        };
  };
  const step = (time: number) => {
    const now = motion.current;
    const element = body.current;
    if (!now || !element) return;
    const dt = now.last ? Math.min(time - now.last, 50) : 0;
    now.last = time;
    const degrees = now.held ? now.swing.hold(dt, now.hand) : now.swing.fall(dt);
    if (!now.held && now.swing.settled()) {
      element.style.rotate = '';
      motion.current = null;
      setHold((was) => (was === 'dizzy' ? was : 'land'));
      return;
    }
    element.style.rotate = `${degrees.toFixed(2)}deg`;
    now.frame = requestAnimationFrame(step);
  };
  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const start = press.current;
    if (!start || !desktop) return;
    if (!start.moved) {
      if (Math.hypot(event.screenX - start.x, event.screenY - start.y) < DRAG_SLOP) return;
      start.moved = true;
      setHold('drag');
      desktop.dragStart();
      if (motion.current) motion.current.frame = requestAnimationFrame(step);
    }
    desktop.dragMove();
    // The window follows the cursor, so the screen position is where the hand really is.
    const now = motion.current;
    if (now) now.hand = { x: event.screenX / now.zoom, y: event.screenY / now.zoom };
  };
  const onPointerUp = () => {
    const start = press.current;
    press.current = null;
    if (!start?.moved || !desktop) return;
    desktop.dragEnd();
    dragged.current = true;
    // It stands up again from wherever it was, then lands; dizzy, it starts reeling right away.
    if (motion.current) {
      motion.current.held = false;
      setHold(motion.current.swing.dizzy() ? 'dizzy' : 'fall');
    } else setHold('land');
  };
  // A click that was the end of a drag is not a poke.
  const onClick = () => {
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    if (agent) react('nod');
  };

  const usageLabel = usage
    ? copy.float.usageLeft(usageLeft(usage), usageRenewal(usage.resetsAt, locale))
    : '';
  const label = [
    agent ? `${agent.agent.name}: ${agent.say ?? ''}`.trim() : (who ?? copy.vitrina.empty),
    usageLabel,
  ]
    .filter(Boolean)
    .join('. ');

  return (
    <div className="float__stage">
      <div className="float__news" role="status">
        {news && (
          <p key={news.id} className="float__bubble" data-kind={news.kind}>
            {who && <span className="float__who">{who}</span>}
            {news.text}
          </p>
        )}
        {!news && !hold && usageActive && usageLabel && (
          // Already in the character's label: not read out again each time the mouse passes.
          <p className="float__bubble" aria-hidden="true">
            {usageLabel}
          </p>
        )}
      </div>
      <button
        type="button"
        ref={body}
        className="float__body"
        data-hold={hold ?? undefined}
        data-call={news?.stay ? '' : undefined}
        data-walk={walk?.side}
        aria-label={label}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClick={onClick}
        onMouseEnter={() => setUsageHover(true)}
        onMouseLeave={() => setUsageHover(false)}
        onFocus={() => setUsageFocus(true)}
        onBlur={() => setUsageFocus(false)}
      >
        {usage && !hold && (usageActive || usageStaysVisible(usage)) && (
          <UsageBattery usage={usage} />
        )}
        {hold === 'dizzy' && (
          // Three little stars circling its head while it gets its balance back.
          <span className="float__dizzy" aria-hidden="true">
            <span>
              <i />
              <i />
              <i />
            </span>
          </span>
        )}
        {agent ? (
          <Character
            avatar={avatar}
            state={shown ?? agent.state}
            task={taskFromStatus(agent)}
            reaction={reaction ?? undefined}
            size={size}
            seed={agent.agent.id}
          />
        ) : (
          // No agent has reported yet: the character waits, asleep.
          <Character avatar={avatar} state="sleeping" size={size} />
        )}
      </button>
    </div>
  );
}
