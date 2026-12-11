// /v/:id?app — the desktop app's own window: pick the character that stands on your screen
// on a turntable, and its size, see every AI that is connected, and the room where they are
// all together. The choices go to the app through window.glimoApp (apps/desktop/src/app.cts);
// opened in a browser, without the app, only the list and the room show.

import { Glim } from '@glimo/glim';
import { STATE_LABEL, sortByUrgency } from '@glimo/spec';
import { useEffect, useRef, useState } from 'react';
import { Room } from '../components/Room';
import { Turntable } from '../components/Turntable';
import type { Character as Avatar } from '../lib/characters';
import { useCopy, useLocale } from '../lib/i18n';
import { useLiveVitrina } from '../lib/useLiveVitrina';
import { useNow } from '../lib/useNow';
import { callsYou, sinceLabel } from '../lib/waiting';

const ID_PATTERN = /^v[0-9a-hjkmnp-tv-z]{24}$/;
/** The sizes the app offers, in the same order as copy.desk.sizes. */
const SCALES = [0.75, 1, 1.25, 1.5] as const;
/**
 * The character on your screen changes once the turntable stops: turning past three of them
 * should not swap the one on your screen three times.
 */
const SETTLE_MS = 380;

interface Choice {
  avatar: Avatar;
  scale: number;
}

interface AppBridge {
  get(): Promise<Choice>;
  set(choice: Partial<Choice>): void;
}

declare global {
  interface Window {
    glimoApp?: AppBridge;
  }
}

export default function DeskPage({ path }: { path: string }) {
  const copy = useCopy();
  const locale = useLocale();
  const candidate = path.split('/')[2] ?? '';
  const id = ID_PATTERN.test(candidate) ? candidate : null;
  const { agents } = useLiveVitrina(id);
  const sorted = sortByUrgency(agents);
  const now = useNow(sorted.some((agent) => callsYou(agent.state)));
  const [choice, setChoice] = useState<Choice | null>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    document.title = copy.desk.title;
    void window.glimoApp?.get().then(setChoice);
  }, [copy.desk.title]);
  useEffect(() => () => clearTimeout(settle.current), []);

  const pickAvatar = (avatar: Avatar) => {
    setChoice((current) => (current ? { ...current, avatar } : current));
    clearTimeout(settle.current);
    settle.current = setTimeout(() => window.glimoApp?.set({ avatar }), SETTLE_MS);
  };
  const pickScale = (scale: number) => {
    setChoice((current) => (current ? { ...current, scale } : current));
    window.glimoApp?.set({ scale });
  };
  const sizeIndex = choice ? Math.max(0, SCALES.indexOf(choice.scale as never)) : 1;

  return (
    <main id="main" className="desk">
      <header className="desk__head">
        <span className="desk__brand">glimo</span>
        <span className="desk__live" data-on={sorted.length > 0 || undefined}>
          <span className="desk__live-dot" aria-hidden="true" />
          {sorted.length > 0 ? copy.desk.live(sorted.length) : copy.desk.liveNone}
        </span>
      </header>

      {choice && (
        <section className="desk__hero" aria-labelledby="desk-character">
          <h2 id="desk-character" className="desk__hero-title">
            {copy.desk.character}
          </h2>
          <p className="desk__hero-hint">{copy.desk.characterHint}</p>
          <Turntable value={choice.avatar} scale={choice.scale} onChange={pickAvatar} />
          <fieldset className="desk__sizes" style={{ ['--size-at' as string]: sizeIndex }}>
            <legend className="sr-only">{copy.desk.size}</legend>
            <span className="desk__sizes-label" aria-hidden="true">
              {copy.desk.size}
            </span>
            <div className="desk__sizes-track">
              <span className="desk__sizes-pill" aria-hidden="true" />
              {SCALES.map((scale, index) => (
                <button
                  key={scale}
                  type="button"
                  className="desk__size"
                  aria-pressed={choice.scale === scale}
                  onClick={() => pickScale(scale)}
                >
                  {copy.desk.sizes[index]}
                </button>
              ))}
            </div>
          </fieldset>
        </section>
      )}

      <section className="desk__part" aria-labelledby="desk-agents">
        <h2 id="desk-agents" className="desk__title">
          {copy.desk.agents}
        </h2>
        {sorted.length === 0 ? (
          <p className="desk__hint">{copy.desk.agentsEmpty}</p>
        ) : (
          <ul className="desk__agents">
            {sorted.map((agent) => {
              const since =
                now !== null && callsYou(agent.state)
                  ? sinceLabel(locale, agent.updatedAt, now)
                  : null;
              return (
                <li key={agent.agent.id} className="desk__agent" data-state={agent.state}>
                  <Glim state={agent.state} size={40} seed={agent.agent.id} alt="" />
                  <span className="desk__agent-text">
                    <span className="desk__agent-name">{agent.agent.name}</span>
                    <span className="desk__agent-say">
                      {agent.say || STATE_LABEL[locale][agent.state]}
                    </span>
                  </span>
                  <span className="desk__agent-state">
                    {STATE_LABEL[locale][agent.state]}
                    {since ? <span className="desk__agent-since">{since}</span> : null}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {sorted.length > 0 && (
        <section className="desk__part" aria-labelledby="desk-room">
          <h2 id="desk-room" className="desk__title">
            {copy.desk.room}
          </h2>
          <p className="desk__hint">{copy.desk.roomHint}</p>
          <Room agents={sorted} />
        </section>
      )}
    </main>
  );
}
