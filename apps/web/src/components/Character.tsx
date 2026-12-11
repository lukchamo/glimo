// One character, whoever draws it: the glim's own avatars (SVG and CSS), or the Rive trial
// (buddy). Every place that shows the character the person picked goes through here.

import { Glim, type GlimTask, type Reaction } from '@glimo/glim';
import type { GlimState } from '@glimo/spec';
import type { Character as Pick } from '../lib/characters';
import { useLocale } from '../lib/i18n';
import { RiveCharacter } from './RiveCharacter';

export function Character({
  avatar,
  state,
  task,
  reaction,
  size,
  seed,
  alive,
}: {
  avatar: Pick;
  state: GlimState;
  task?: GlimTask | null;
  reaction?: { kind: Reaction; id: number };
  size: number;
  seed?: string;
  alive?: boolean;
}) {
  const locale = useLocale();
  if (avatar === 'buddy') {
    return (
      <RiveCharacter state={state} task={task} reaction={reaction} size={size} alive={alive} />
    );
  }
  return (
    <Glim
      state={state}
      avatar={avatar}
      task={task ?? undefined}
      reaction={reaction}
      size={size}
      seed={seed}
      locale={locale}
      alive={alive}
      alt=""
    />
  );
}
