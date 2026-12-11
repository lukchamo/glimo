// Every character the person can pick: the glim's own avatars plus the Rive trial.
import { AVATARS } from '@glimo/glim';

export const CHARACTERS = [...AVATARS, 'buddy'] as const;
export type Character = (typeof CHARACTERS)[number];

export const characterFrom = (value: string | null): Character | undefined =>
  CHARACTERS.find((one) => one === value);
