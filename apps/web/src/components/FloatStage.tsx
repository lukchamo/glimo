// The floating glim, alone: used by the desktop app (/v/:id?float) and by the vitrina's
// floating window. It tells you the news in a bubble (done, or it needs you) with the
// agent's own words, and you can poke it, or pick it up and drop it somewhere else.
// On the desktop, when you are away from your AI, it calls you itself: it comes to the
// front, hops to get your attention every few seconds, and the bubble waits for you.

import { type Avatar, Glim, type Reaction, taskFromStatus } from '@glimo/glim';
import type { GlimoStatus } from '@glimo/spec';
import { type PointerEvent, useEffect, useRef, useState } from 'react';
import { useCopy, useLocale } from '../lib/i18n';
import { useSettled } from '../lib/useSettled';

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
}

declare global {
  interface Window {
    glimoDesktop?: DesktopBridge;
  }
}

/** `stay`: you were away, so the character calls you and the bubble waits for the next status. */
type News = { kind: 'done' | 'waiting' | 'tired'; text: string; id: string; stay: boolean };

/** How long "done" stays in the bubble; "it needs you" stays until it no longer does. */
const DONE_BUBBLE_MS = 8000;
/** A press that moves less than this is a poke, not a drag. */
const DRAG_SLOP = 4;
const LAND_MS = 360;
/** While nothing is going on, a little walk every two to five minutes. */
const STROLL_EVERY_MS = [120_000, 300_000] as const;
/** As long as the app takes to move the window (apps/desktop/src/stroll.ts). */
const STROLL_MS = 1500;

const motionOff = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
  document.documentElement.dataset.glimMotion === 'off';

const isNews = (state: string): state is News['kind'] =>
  state === 'done' || state === 'waiting' || state === 'tired';

export function FloatStage({
  agent,
  avatar,
  size,
}: {
  agent: GlimoStatus | undefined;
  avatar: Avatar;
  size: number;
}) {
  const copy = useCopy();
  const locale = useLocale();
  const shown = useSettled(agent);
  const [news, setNews] = useState<News | null>(null);
  const [reaction, setReaction] = useState<{ kind: Reaction; id: number } | null>(null);
  const [hold, setHold] = useState<'drag' | 'land' | null>(null);
  const [walk, setWalk] = useState<{ side: 'left' | 'right'; id: number } | null>(null);
  const previous = useRef<GlimoStatus | undefined>(undefined);
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null);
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
  const latest = useRef({ agent, copy });
  latest.current = { agent, copy };
  const key = agent ? `${agent.agent.id}|${agent.state}|${agent.updatedAt}` : '';
  useEffect(() => {
    const { agent: now, copy: text } = latest.current;
    const before = previous.current;
    previous.current = now;
    if (!now || !isNews(now.state)) return setNews(null);
    const kind = now.state;
    const same = before && before.agent.id === now.agent.id && before.state === kind;
    if (same || (!before && kind !== 'tired')) return;
    const fallback = {
      done: text.float.done,
      waiting: text.float.needsYou,
      tired: text.float.outOfUsage,
    };
    const said = now.say || fallback[kind];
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
    if (news?.kind !== 'done' || news.stay) return;
    const timer = setTimeout(() => setNews(null), DONE_BUBBLE_MS);
    return () => clearTimeout(timer);
  }, [news]);

  useEffect(() => {
    if (hold !== 'land') return;
    const timer = setTimeout(() => setHold(null), LAND_MS);
    return () => clearTimeout(timer);
  }, [hold]);

  // Now and then, while it has nothing to tell you, it takes a few steps to one side and
  // stops. Only on the desktop, never while you hold it, call you or prefer less motion.
  const resting = agent !== undefined && (shown ?? agent.state) === 'idle' && !news?.stay && !hold;
  useEffect(() => {
    const stroll = window.glimoDesktop?.stroll;
    if (!resting || walk || !stroll || motionOff()) return;
    const [min, max] = STROLL_EVERY_MS;
    const timer = setTimeout(
      () =>
        stroll().then(
          (dx) => dx !== 0 && setWalk({ side: dx < 0 ? 'left' : 'right', id: Date.now() }),
          () => {},
        ),
      min + Math.random() * (max - min),
    );
    return () => clearTimeout(timer);
  }, [resting, walk]);

  useEffect(() => {
    if (!walk) return;
    const timer = setTimeout(() => setWalk(null), STROLL_MS);
    return () => clearTimeout(timer);
  }, [walk]);

  // Pick it up and drop it: only the desktop app can move its window.
  const desktop = typeof window !== 'undefined' ? window.glimoDesktop : undefined;
  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !desktop) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    press.current = { x: event.screenX, y: event.screenY, moved: false };
  };
  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const start = press.current;
    if (!start || !desktop) return;
    if (!start.moved) {
      if (Math.hypot(event.screenX - start.x, event.screenY - start.y) < DRAG_SLOP) return;
      start.moved = true;
      setHold('drag');
      desktop.dragStart();
    }
    desktop.dragMove();
  };
  const onPointerUp = () => {
    const start = press.current;
    press.current = null;
    if (!start?.moved || !desktop) return;
    desktop.dragEnd();
    dragged.current = true;
    setHold('land');
  };
  // A click that was the end of a drag is not a poke.
  const onClick = () => {
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    if (agent) react('nod');
  };

  const label = agent ? `${agent.agent.name}: ${agent.say ?? ''}`.trim() : copy.vitrina.empty;

  return (
    <div className="float__stage">
      <div className="float__news" role="status">
        {news && (
          <p key={news.id} className="float__bubble" data-kind={news.kind}>
            {news.text}
          </p>
        )}
      </div>
      <button
        type="button"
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
      >
        {agent ? (
          <Glim
            state={shown ?? agent.state}
            avatar={avatar}
            task={taskFromStatus(agent)}
            reaction={reaction ?? undefined}
            size={size}
            seed={agent.agent.id}
            locale={locale}
            alt=""
          />
        ) : (
          // No agent has reported yet: the character waits, asleep and faded.
          <span className="float__idle">
            <Glim state="sleeping" avatar={avatar} size={size} locale={locale} alive={false} />
          </span>
        )}
      </button>
    </div>
  );
}
