// One character, whoever draws it: Rive for those with a file (RIVE_ART), the glim (SVG and
// CSS) for the rest. Every place that shows the character the person picked goes through here.

import { Glim, type GlimTask, type Reaction } from '@glimo/glim';
import type { GlimState } from '@glimo/spec';
import { type Character as Pick, RIVE_ART } from '../lib/characters';
import { useLocale } from '../lib/i18n';
import { PASTIMES, type Pastime, RiveCharacter } from './RiveCharacter';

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
  reaction?: { kind: Reaction | Pastime; id: number };
  size: number;
  seed?: string;
  alive?: boolean;
}) {
  const locale = useLocale();
  const art = RIVE_ART[avatar];
  if (art) {
    // A new key for another character: the player loads one file for its whole life.
    return (
      <RiveCharacter
        key={avatar}
        art={art}
        state={state}
        task={task}
        reaction={reaction}
        size={size}
        alive={alive}
      />
    );
  }
  // Only Rive draws Compa: never reached, it says so to the types.
  if (avatar === 'buddy') return null;
  // The glim has no pastimes: it simply rests.
  const kind = reaction?.kind;
  const glimReaction =
    reaction && kind && !(PASTIMES as readonly string[]).includes(kind)
      ? { kind: kind as Reaction, id: reaction.id }
      : undefined;
  return (
    <Glim
      state={state}
      avatar={avatar}
      task={task ?? undefined}
      reaction={glimReaction}
      size={size}
      seed={seed}
      locale={locale}
      alive={alive}
      alt=""
    />
  );
}
