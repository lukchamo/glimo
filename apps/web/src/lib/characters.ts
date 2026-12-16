// Every character the person can pick: the glim's own avatars plus the Rive trial.
import { AVATARS } from '@glimo/glim';

export const CHARACTERS = [...AVATARS, 'buddy'] as const;
export type Character = (typeof CHARACTERS)[number];

/**
 * Characters drawn by Rive (apps/web/rive): their file, the still drawing shown until the canvas
 * holds them, and where that drawing sits over the canvas, as shares of it (build-character.mjs
 * prints it). The rest are drawn by the glim (SVG and CSS).
 */
export interface RiveArt {
  src: string;
  still: string;
  box: { left: number; top: number; width: number; height: number };
}
export const RIVE_ART: Partial<Record<Character, RiveArt>> = {
  buddy: {
    src: '/rive/buddy.riv',
    still: '/rive/buddy.svg',
    box: { left: 27.27, top: 14.91, width: 45.32, height: 81.35 },
  },
  star: {
    src: '/rive/estrella.riv',
    still: '/rive/estrella.svg',
    box: { left: 19.06, top: 16.61, width: 61.87, height: 79.13 },
  },
  lighthouse: {
    src: '/rive/faro.riv',
    still: '/rive/faro.svg',
    box: { left: 22.13, top: 16.18, width: 55.67, height: 80.19 },
  },
  glim: {
    src: '/rive/glim.riv',
    still: '/rive/glim.svg',
    box: { left: 13.17, top: 16.4, width: 73.67, height: 79.47 },
  },
  person: {
    src: '/rive/persona.riv',
    still: '/rive/persona.svg',
    box: { left: 31.26, top: 16.39, width: 37.45, height: 79.72 },
  },
};

export const characterFrom = (value: string | null): Character | undefined =>
  CHARACTERS.find((one) => one === value);
