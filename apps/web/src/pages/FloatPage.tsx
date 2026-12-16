// /v/:id?float — only the glim, on a transparent page. The desktop app (apps/desktop) opens
// it in a frameless, see-through window that stays on top, so the character stands on the
// desktop by itself. With `ai` in the address it follows only that AI's sessions: the app
// opens one window for each. Watching only needs the address, so no key ever reaches this page.

import { sortByUrgency } from '@glimo/spec';
import { useEffect, useState } from 'react';
import { FloatStage } from '../components/FloatStage';
import { aiFrom, sessionsOf } from '../lib/ais';
import { type Character, characterFrom } from '../lib/characters';
import { useLiveVitrina } from '../lib/useLiveVitrina';

const ID_PATTERN = /^v[0-9a-hjkmnp-tv-z]{24}$/;
const SIZE = 168;

function avatarFrom(search: string): Character {
  return characterFrom(new URLSearchParams(search).get('avatar')) ?? 'person';
}

export default function FloatPage({ path }: { path: string }) {
  const candidate = path.split('/')[2] ?? '';
  const id = ID_PATTERN.test(candidate) ? candidate : null;
  const { agents } = useLiveVitrina(id);
  const [ai] = useState(() => aiFrom(new URLSearchParams(location.search).get('ai')));
  const agent = sortByUrgency(sessionsOf(agents, ai?.id))[0];
  const [avatar, setAvatar] = useState<Character>(() => avatarFrom(location.search));

  // The app swaps the character without reloading the page; the address keeps up, so a
  // reload later shows the same one.
  useEffect(() => {
    return window.glimoDesktop?.onAvatar?.((asked) => {
      const next = characterFrom(asked);
      if (!next) return;
      setAvatar(next);
      const address = new URL(location.href);
      address.searchParams.set('avatar', next);
      history.replaceState(null, '', address);
    });
  }, []);

  // The page itself is see-through: only the character shows on the desktop.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.float = '';
    return () => {
      delete root.dataset.float;
    };
  }, []);

  useEffect(() => {
    document.title = agent ? `${agent.agent.name} · Glimo` : 'Glimo';
  }, [agent]);

  return (
    <main id="main">
      <FloatStage agent={agent} avatar={avatar} size={SIZE} who={ai?.name} />
    </main>
  );
}
