// The characters, on the home page. Each one shows a different moment of the work, drawn by
// Rive like in the desktop app. The page is prerendered: until the section comes into view,
// and on the server, each card shows its still drawing, and the Rive engine is not loaded.

import type { GlimTask } from '@glimo/glim';
import type { GlimState } from '@glimo/spec';
import { useEffect, useRef, useState } from 'react';
import { type Character as Pick, RIVE_ART } from '../lib/characters';
import { useCopy } from '../lib/i18n';
import type { Character as Live } from './Character';

const SIZE = 132;

/** Who shows what: busy with a task, waiting for you, or done. */
const CAST: { avatar: Pick; state: GlimState; task?: GlimTask }[] = [
  { avatar: 'buddy', state: 'working', task: 'code' },
  { avatar: 'star', state: 'working', task: 'write' },
  { avatar: 'lighthouse', state: 'working', task: 'search' },
  { avatar: 'glim', state: 'waiting' },
  { avatar: 'person', state: 'done' },
];

export function Cast() {
  const copy = useCopy();
  const list = useRef<HTMLUListElement>(null);
  const [Character, setCharacter] = useState<typeof Live | null>(null);

  // Load the engine once the cards are about to be seen.
  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        void import('./Character').then((module) => setCharacter(() => module.Character));
      },
      { rootMargin: '200px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <section className="section" id="characters">
      <div className="wrap">
        <div className="section__head">
          <h2>{copy.cast.title}</h2>
          <p>{copy.cast.lead}</p>
        </div>
        <ul className="cast" ref={list}>
          {CAST.map(({ avatar, state, task }) => (
            <li key={avatar}>
              <article className="cast__card">
                <div className="cast__stage">
                  {Character ? (
                    <Character avatar={avatar} state={state} task={task} size={SIZE} />
                  ) : (
                    <Still avatar={avatar} />
                  )}
                </div>
                <h3>{copy.float.avatars[avatar]}</h3>
                <p>{copy.desk.about[avatar]}</p>
              </article>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** The drawing RiveCharacter shows before its canvas is ready, in the same place. */
function Still({ avatar }: { avatar: Pick }) {
  const art = RIVE_ART[avatar];
  if (!art) return null;
  return (
    <span className="rive-character" style={{ width: SIZE, height: SIZE }} aria-hidden="true">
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
    </span>
  );
}
