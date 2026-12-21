// /v/:id?app — the desktop app's own window: pick each AI's character on a turntable, whether
// it stands on your screen, and their size, turn on the AIs Glimo listens to, see every AI
// that is connected, and the room where they are all together. The choices go to the app
// through window.glimoApp (apps/desktop/src/app.cts); opened in a browser, without the app,
// only the list and the room show.

import { Glim } from '@glimo/glim';
import { STATE_LABEL, sortByUrgency } from '@glimo/spec';
import { useEffect, useRef, useState } from 'react';
import { Room } from '../components/Room';
import { Turntable } from '../components/Turntable';
import { AIS, type Ai } from '../lib/ais';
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
/** The longest part of the opening entrance (stage, characters, notebook heads), with margin. */
const ENTRANCE_MS = 1400;

type Ais = Record<Ai, boolean>;

interface Choice {
  characters: Record<Ai, { avatar: Avatar; shown: boolean }>;
  /** The AIs that have a character to choose: the connected ones. */
  slots: Ai[];
  scale: number;
  /** Null when the window shows a project's vitrina: its CLI connects the AIs. */
  ais: Ais | null;
}

interface AppBridge {
  get(): Promise<Choice>;
  set(choice: { who: Ai; avatar?: Avatar; shown?: boolean } | { scale: number }): void;
  connect(who: Ai, on: boolean): Promise<Ais | null>;
  /** Something changed in the app: here, in the tray or by right-clicking a character. */
  onChanged(listener: () => void): () => void;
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
  const hasAgents = sorted.length > 0;
  const now = useNow(sorted.some((agent) => callsYou(agent.state)));
  const [intro, setIntro] = useState(false);
  const introduced = useRef(false);
  const [entranceActive, setEntranceActive] = useState(false);
  const seenAgents = useRef(
    new Map<string, { state: string; arrivedAt?: number; changedAt?: number }>(),
  );
  const agentListStarted = useRef(false);
  const [choice, setChoice] = useState<Choice | null>(null);
  const hasChoice = choice !== null;
  const [picked, setPicked] = useState<Ai>('claude');
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [busy, setBusy] = useState<Ai | null>(null);
  const [failed, setFailed] = useState<Ai | null>(null);

  useEffect(() => {
    let frame = 0;
    let done: ReturnType<typeof setTimeout> | undefined;
    let lastPlayed = 0;
    let wasHidden = document.visibilityState !== 'visible';
    const play = () => {
      cancelAnimationFrame(frame);
      setEntranceActive(false);
      frame = requestAnimationFrame(() => setEntranceActive(true));
      lastPlayed = Date.now();
      // Over once everything has come in: a turntable re-keyed for another AI must not replay it.
      clearTimeout(done);
      done = setTimeout(() => setEntranceActive(false), ENTRANCE_MS);
    };
    const visible = () => {
      if (!hasChoice) return;
      if (document.visibilityState !== 'visible') {
        wasHidden = true;
        return;
      }
      if (wasHidden) {
        wasHidden = false;
        if (document.querySelector('.desk__hero') && Date.now() - lastPlayed >= 2000) play();
        return;
      }
      if (lastPlayed === 0)
        frame = requestAnimationFrame(() => {
          if (document.visibilityState === 'visible' && document.querySelector('.desk__hero'))
            play();
        });
    };
    document.addEventListener('visibilitychange', visible);
    if (document.visibilityState === 'visible') visible();
    return () => {
      document.removeEventListener('visibilitychange', visible);
      cancelAnimationFrame(frame);
      clearTimeout(done);
    };
  }, [hasChoice]);

  useEffect(() => {
    document.title = copy.desk.title;
  }, [copy.desk.title]);
  useEffect(() => {
    if (!hasAgents || introduced.current) return;
    introduced.current = true;
    setIntro(true);
    const timer = setTimeout(() => setIntro(false), 600);
    return () => clearTimeout(timer);
  }, [hasAgents]);
  // What the app has is the truth: asked at the start and again when it says it changed. Not
  // while the turntable is still turning: the app does not know about that choice yet.
  useEffect(() => {
    const ask = () =>
      void window.glimoApp?.get().then((now) => {
        if (now && settle.current === undefined) setChoice(now);
      });
    ask();
    const off = window.glimoApp?.onChanged(ask);
    return () => {
      off?.();
      clearTimeout(settle.current);
    };
  }, []);

  /** Whose character is on the turntable. */
  const who = choice?.slots.includes(picked) ? picked : (choice?.slots[0] ?? 'claude');
  const character = choice?.characters[who];
  const pending = useRef<(() => void) | null>(null);
  const flush = () => {
    clearTimeout(settle.current);
    settle.current = undefined;
    pending.current?.();
    pending.current = null;
  };
  const pickAvatar = (avatar: Avatar) => {
    setChoice((current) => {
      if (!current) return current;
      const characters = { ...current.characters };
      characters[who] = { ...characters[who], avatar };
      return { ...current, characters };
    });
    clearTimeout(settle.current);
    pending.current = () => window.glimoApp?.set({ who, avatar });
    settle.current = setTimeout(flush, SETTLE_MS);
  };
  const pickWho = (ai: Ai) => {
    // The choice still settling belongs to the other AI: say it now.
    flush();
    setPicked(ai);
  };
  /** Each AI's character goes on and off the screen by itself: one switch each. */
  const toggleShown = (ai: Ai) => {
    const now = choice?.characters[ai];
    if (!now) return;
    setChoice((current) => {
      if (!current) return current;
      const characters = { ...current.characters };
      characters[ai] = { ...characters[ai], shown: !now.shown };
      return { ...current, characters };
    });
    window.glimoApp?.set({ who: ai, shown: !now.shown });
  };
  const pickScale = (scale: number) => {
    setChoice((current) => (current ? { ...current, scale } : current));
    window.glimoApp?.set({ scale });
  };
  const toggleAi = async (ai: Ai) => {
    const ais = choice?.ais;
    const bridge = window.glimoApp;
    if (!ais || !bridge || busy) return;
    const wanted = !ais[ai];
    setBusy(ai);
    setFailed(null);
    const now = await bridge.connect(ai, wanted).catch(() => null);
    setBusy(null);
    if (now) setChoice((current) => (current ? { ...current, ais: now } : current));
    if (!now || now[ai] !== wanted) setFailed(ai);
  };
  const sizeIndex = choice ? Math.max(0, SCALES.indexOf(choice.scale as never)) : 1;
  const arrivingAgents = new Set<string>();
  const changedStates = new Set<string>();
  const presentIds = new Set<string>();
  const eventNow = Date.now();
  for (const agent of sorted) {
    const id = agent.agent.id;
    presentIds.add(id);
    const previous = seenAgents.current.get(id);
    if (previous === undefined) {
      seenAgents.current.set(id, {
        state: agent.state,
        ...(agentListStarted.current ? { arrivedAt: eventNow } : {}),
      });
    } else if (previous.state !== agent.state) {
      seenAgents.current.set(id, { ...previous, state: agent.state, changedAt: eventNow });
    }
    const current = seenAgents.current.get(id);
    if (current?.arrivedAt !== undefined && eventNow - current.arrivedAt < 600)
      arrivingAgents.add(id);
    if (current?.changedAt !== undefined && eventNow - current.changedAt < 600)
      changedStates.add(id);
  }
  for (const id of seenAgents.current.keys())
    if (!presentIds.has(id)) seenAgents.current.delete(id);
  if (sorted.length > 0) agentListStarted.current = true;

  return (
    <main id="main" className="desk">
      <div className="desk__stage">
        <header className="desk__stage-head">
          <span className="desk__brand">glimo</span>
        </header>
        {choice && character && (
          <section
            className="desk__hero"
            data-entering={entranceActive || undefined}
            aria-labelledby="desk-character"
          >
            <h2 id="desk-character" className="desk__hero-title">
              {choice.slots.length > 1 ? copy.desk.characters : copy.desk.character}
            </h2>
            <p className="desk__hero-hint">
              {choice.slots.length > 1 ? copy.desk.charactersHint : copy.desk.characterHint}
            </p>
            {choice.slots.length > 1 && (
              <fieldset
                className="desk__who"
                style={{ ['--size-at' as string]: choice.slots.indexOf(who) }}
              >
                <legend className="sr-only">{copy.desk.whose}</legend>
                <div className="desk__sizes-track" data-count={choice.slots.length}>
                  <span className="desk__sizes-pill" aria-hidden="true" />
                  {AIS.filter((ai) => choice.slots.includes(ai.id)).map((ai) => (
                    <button
                      key={ai.id}
                      type="button"
                      className="desk__size"
                      aria-pressed={who === ai.id}
                      onClick={() => pickWho(ai.id)}
                    >
                      {ai.name}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            {/* A new turntable for each AI, so it opens on its own character without turning. */}
            <Turntable
              key={who}
              value={character.avatar}
              scale={choice.scale}
              onChange={pickAvatar}
              stageEntering={entranceActive}
            />
            <ul className="desk__shown-list">
              {AIS.filter((ai) => choice.slots.includes(ai.id)).map((ai) => {
                const shown = choice.characters[ai.id].shown;
                return (
                  <li key={ai.id} className="desk__shown">
                    <span className="desk__ai-text">
                      <span className="desk__ai-name" id={`desk-shown-${ai.id}`}>
                        {choice.slots.length > 1 ? copy.desk.shownOf(ai.name) : copy.desk.shown}
                      </span>
                      <span className="desk__shown-about" id={`desk-shown-about-${ai.id}`}>
                        {shown ? copy.desk.shownHint : copy.desk.hiddenHint}
                      </span>
                    </span>
                    <button
                      type="button"
                      role="switch"
                      className="desk__switch"
                      aria-checked={shown}
                      aria-labelledby={`desk-shown-${ai.id}`}
                      aria-describedby={`desk-shown-about-${ai.id}`}
                      onClick={() => toggleShown(ai.id)}
                    >
                      <span className="desk__switch-thumb" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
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
      </div>

      <div
        className={`desk__notebook${intro ? ' desk__notebook--intro' : ''}`}
        data-entering={entranceActive || undefined}
      >
        <header className="desk__head">
          <span className="desk__live" data-on={sorted.length > 0 || undefined}>
            <span className="desk__live-dot" aria-hidden="true" />
            {sorted.length > 0 ? copy.desk.live(sorted.length) : copy.desk.liveNone}
          </span>
        </header>

        {choice?.ais && (
          <section className="desk__part" aria-labelledby="desk-ais">
            <div className="desk__section-head">
              <span className="desk__index" aria-hidden="true">
                01
              </span>
              <h2 id="desk-ais" className="desk__title">
                {copy.desk.ais}
              </h2>
              <p className="desk__hint">{copy.desk.aisHint}</p>
            </div>
            <ul className="desk__ais">
              {AIS.map((ai) => {
                const on = choice.ais?.[ai.id] ?? false;
                return (
                  <li key={ai.id} className="desk__ai">
                    <span className="desk__ai-text">
                      <span className="desk__ai-name" id={`desk-ai-${ai.id}`}>
                        {ai.name}
                      </span>
                      <span className="desk__ai-about">
                        {failed === ai.id ? copy.desk.aiFailed : copy.desk.aiAbout[ai.id]}
                      </span>
                    </span>
                    <button
                      type="button"
                      role="switch"
                      className="desk__switch"
                      aria-checked={on}
                      aria-labelledby={`desk-ai-${ai.id}`}
                      aria-busy={busy === ai.id || undefined}
                      disabled={busy !== null}
                      onClick={() => void toggleAi(ai.id)}
                    >
                      <span className="desk__switch-thumb" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <section className="desk__part" aria-labelledby="desk-agents">
          <div className="desk__section-head">
            <span className="desk__index" aria-hidden="true">
              02
            </span>
            <h2 id="desk-agents" className="desk__title">
              {copy.desk.agents}
            </h2>
          </div>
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
                  <li
                    key={agent.agent.id}
                    className="desk__agent"
                    data-state={agent.state}
                    data-arrival={(arrivingAgents.has(agent.agent.id) && !intro) || undefined}
                    data-state-changed={changedStates.has(agent.agent.id) || undefined}
                  >
                    <Glim state={agent.state} size={40} seed={agent.agent.id} alt="" />
                    <span className="desk__agent-text">
                      <span className="desk__agent-name">{agent.agent.name}</span>
                      <span className="desk__agent-say">
                        {agent.say || STATE_LABEL[locale][agent.state]}
                      </span>
                    </span>
                    <span className="desk__agent-state">
                      <span key={agent.state} className="desk__state-dot" aria-hidden="true" />
                      <span key={`${agent.state}-label`}>{STATE_LABEL[locale][agent.state]}</span>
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
            <div className="desk__section-head">
              <span className="desk__index" aria-hidden="true">
                03
              </span>
              <h2 id="desk-room" className="desk__title">
                {copy.desk.room}
              </h2>
              <p className="desk__hint">{copy.desk.roomHint}</p>
            </div>
            <div className="desk__room-box">
              <Room
                agents={sorted}
                characters={{
                  claude: choice?.characters.claude?.avatar,
                  codex: choice?.characters.codex?.avatar,
                }}
              />
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
