// A glim that floats over your other windows while you work, in a small window you drag
// wherever you like. Chrome and Edge keep it on top (Document Picture-in-Picture); other
// browsers get a small popup window. Either way it is the same React tree as the vitrina,
// rendered into the other window through a portal, so it follows the live data.

import { AVATARS, type Avatar, Glim, taskFromStatus } from '@glimo/glim';
import { type GlimoStatus, STATE_LABEL } from '@glimo/spec';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useCopy, useLocale } from '../lib/i18n';

interface PictureInPicture {
  requestWindow(options: { width: number; height: number }): Promise<Window>;
}

const SIZE = { width: 240, height: 300 };
const AVATAR_KEY = 'glimo:float-avatar';

/** The other window starts empty: give it the page's styles so the glim looks the same. */
function copyStyles(from: Document, to: Document): void {
  for (const sheet of Array.from(from.styleSheets)) {
    try {
      const style = to.createElement('style');
      style.textContent = Array.from(sheet.cssRules)
        .map((rule) => rule.cssText)
        .join('\n');
      to.head.append(style);
    } catch {
      // A sheet from another origin cannot be read: link it instead.
      if (sheet.href) {
        const link = to.createElement('link');
        link.rel = 'stylesheet';
        link.href = sheet.href;
        to.head.append(link);
      }
    }
  }
}

async function openWindow(title: string): Promise<Window | null> {
  const pip = (window as unknown as { documentPictureInPicture?: PictureInPicture })
    .documentPictureInPicture;
  const win = pip
    ? await pip.requestWindow(SIZE)
    : window.open('', 'glimo-float', `popup,width=${SIZE.width},height=${SIZE.height}`);
  if (!win) return null;
  win.document.title = title;
  win.document.documentElement.lang = document.documentElement.lang;
  copyStyles(document, win.document);
  win.document.body.className = 'float';
  return win;
}

function savedAvatar(): Avatar {
  try {
    const saved = localStorage.getItem(AVATAR_KEY) as Avatar | null;
    if (saved && AVATARS.includes(saved)) return saved;
  } catch {
    // No storage: the default is fine.
  }
  return 'person';
}

export function FloatingGlim({ agent }: { agent: GlimoStatus | undefined }) {
  const copy = useCopy();
  const locale = useLocale();
  const [win, setWin] = useState<Window | null>(null);
  const [avatar, setAvatar] = useState<Avatar>('person');

  useEffect(() => setAvatar(savedAvatar()), []);

  // Closing the small window (or this page) ends the float.
  useEffect(() => {
    if (!win) return;
    const done = () => setWin(null);
    win.addEventListener('pagehide', done);
    const closeIt = () => win.close();
    window.addEventListener('pagehide', closeIt);
    return () => {
      win.removeEventListener('pagehide', done);
      window.removeEventListener('pagehide', closeIt);
    };
  }, [win]);

  const pick = (next: Avatar) => {
    setAvatar(next);
    try {
      localStorage.setItem(AVATAR_KEY, next);
    } catch {
      // Not remembered, still applied.
    }
  };

  const toggle = async () => {
    if (win) {
      win.close();
      setWin(null);
      return;
    }
    try {
      setWin(await openWindow(copy.float.title));
    } catch {
      // The browser said no (no user gesture, blocked popup): nothing opens.
    }
  };

  return (
    <>
      <div className="float-cta">
        <button type="button" className="btn btn--line" onClick={toggle} aria-pressed={!!win}>
          {win ? copy.float.stop : copy.float.start}
        </button>
        <p>{copy.float.hint}</p>
      </div>
      {win &&
        createPortal(
          <main className="float__card">
            {agent ? (
              <>
                <Glim
                  state={agent.state}
                  avatar={avatar}
                  task={taskFromStatus(agent)}
                  size={132}
                  seed={agent.agent.id}
                  locale={locale}
                  alt=""
                />
                <p className="float__name">
                  <strong>{agent.agent.name}</strong> · {STATE_LABEL[locale][agent.state]}
                </p>
                {agent.say && <p className="float__say">{agent.say}</p>}
              </>
            ) : (
              <p className="float__say">{copy.vitrina.empty}</p>
            )}
            <label className="float__pick">
              <span className="sr-only">{copy.float.avatar}</span>
              <select value={avatar} onChange={(e) => pick(e.target.value as Avatar)}>
                {AVATARS.map((option) => (
                  <option key={option} value={option}>
                    {copy.float.avatars[option]}
                  </option>
                ))}
              </select>
            </label>
          </main>,
          win.document.body,
        )}
    </>
  );
}
