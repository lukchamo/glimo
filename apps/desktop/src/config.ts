// Which vitrina to show, and what the person picked. Pure functions, so they are tested
// without Electron. Only the address is read: the key in .glimo/config.json is never
// touched, because watching does not need it.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export const AVATARS = ['person', 'glim', 'star', 'lighthouse', 'buddy'] as const;
export type Avatar = (typeof AVATARS)[number];

/** How big the person wants the character: a share of its usual size. */
export const SCALES = [0.75, 1, 1.25, 1.5] as const;
export type Scale = (typeof SCALES)[number];

/** The character's box at its usual size (the window adds SWING_ROOM around it). */
export const BASE_SIZE = { width: 220, height: 280 } as const;

/** The character's box for a scale. The page is zoomed by the same amount, so all of it grows. */
export function windowSize(scale: Scale): { width: number; height: number } {
  return {
    width: Math.round(BASE_SIZE.width * scale),
    height: Math.round(BASE_SIZE.height * scale),
  };
}

/**
 * See-through room around the character, in page pixels, so it can swing and hang from
 * wherever you hold it without being cut off. The page pads its stage by the same amount
 * (.float__stage in apps/web/src/styles/site.css), and clicks go through it. It is part of
 * the window from the start: a see-through window that changes size on Windows leaves old
 * frames on the screen.
 */
export const SWING_ROOM = { side: 170, above: 60, below: 220 } as const;

/** How far the character's box sits from the window's top left corner, at a scale. */
export function roomOf(scale: Scale): { left: number; top: number } {
  return { left: Math.round(SWING_ROOM.side * scale), top: Math.round(SWING_ROOM.above * scale) };
}

/** The whole window for a character box whose top left corner is at `at`. */
export function frameFor(scale: Scale, at: { x: number; y: number }): Box {
  const { left, top } = roomOf(scale);
  const size = windowSize(scale);
  return {
    x: at.x - left,
    y: at.y - top,
    width: size.width + 2 * left,
    height: size.height + top + Math.round(SWING_ROOM.below * scale),
  };
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Where a window of this size may be, so that all of it stays on the screen: inside the
 * area (the screen without its taskbar). Dragging or walking can never take it out of sight.
 */
export function keepInside(
  point: { x: number; y: number },
  size: { width: number; height: number },
  area: Box,
): { x: number; y: number } {
  const clamp = (value: number, min: number, max: number) =>
    Math.round(Math.min(Math.max(value, min), Math.max(min, max)));
  return {
    x: clamp(point.x, area.x, area.x + area.width - size.width),
    y: clamp(point.y, area.y, area.y + area.height - size.height),
  };
}

export interface Vitrina {
  /** Where the vitrina lives, without a trailing slash. */
  url: string;
  id: string;
}

export interface Settings {
  avatar: Avatar;
  onTop: boolean;
  /** Where the person left the window; null until they move it. */
  position: { x: number; y: number } | null;
  /** Apps where the AI lives: when none is in front, the character calls you with its news. */
  watch: string[];
  /** Whether the welcome (connect Claude Code, or not now) was already shown. */
  welcomed: boolean;
  /** How big the character is. */
  scale: Scale;
}

export const DEFAULT_SETTINGS: Settings = {
  avatar: 'person',
  onTop: true,
  position: null,
  watch: ['claude'],
  welcomed: false,
  scale: 1,
};

const ID = /^v[0-9a-hjkmnp-tv-z]{24}$/;
const DEFAULT_URL = 'https://glimo.dev';

/** The nearest .glimo/config.json, walking up from `start`, like the CLI does. */
export function findConfig(start: string): string | null {
  for (let dir = resolve(start); ; dir = dirname(dir)) {
    const file = join(dir, '.glimo', 'config.json');
    if (existsSync(file)) return file;
    if (dirname(dir) === dir) return null;
  }
}

function httpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin : null;
  } catch {
    return null;
  }
}

/**
 * The project vitrina to open instead of the app's own, if any. Only while developing Glimo:
 * an installed app starts wherever Windows or the installer happened to be (even inside a
 * project folder), so it always uses the vitrina inside the app, the one Claude Code is
 * connected to.
 */
export function projectVitrina(
  installed: boolean,
  env: NodeJS.ProcessEnv,
  cwd: string,
): Vitrina | null {
  return installed ? null : readVitrina(env, cwd);
}

/**
 * The vitrina to open. Environment first (GLIMO_URL, GLIMO_VITRINA), then the CLI config.
 * Null when there is none yet, or when what is there does not look like a vitrina.
 */
export function readVitrina(env: NodeJS.ProcessEnv, cwd: string): Vitrina | null {
  const file = findConfig(cwd);
  let saved: Record<string, unknown> = {};
  if (file) {
    try {
      saved = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    } catch {
      // A broken config is the same as none.
    }
  }
  const url = httpUrl(env.GLIMO_URL ?? saved.url ?? DEFAULT_URL);
  const id = env.GLIMO_VITRINA ?? saved.id;
  return url && typeof id === 'string' && ID.test(id) ? { url, id } : null;
}

/** The page the window shows: the vitrina's float view, only the character. */
export function floatUrl({ url, id }: Vitrina, avatar: Avatar): string {
  const page = new URL(`/v/${id}`, url);
  page.searchParams.set('float', '');
  page.searchParams.set('avatar', avatar);
  return page.toString();
}

/** Saved settings, keeping only what is valid; anything else falls back to the default. */
export function parseSettings(text: string | null): Settings {
  if (!text) return DEFAULT_SETTINGS;
  try {
    const raw = JSON.parse(text) as Partial<Record<keyof Settings, unknown>>;
    const position = raw.position as { x?: unknown; y?: unknown } | null | undefined;
    return {
      avatar: AVATARS.find((avatar) => avatar === raw.avatar) ?? DEFAULT_SETTINGS.avatar,
      onTop: typeof raw.onTop === 'boolean' ? raw.onTop : DEFAULT_SETTINGS.onTop,
      position:
        position && Number.isInteger(position.x) && Number.isInteger(position.y)
          ? { x: position.x as number, y: position.y as number }
          : null,
      watch:
        Array.isArray(raw.watch) &&
        raw.watch.length > 0 &&
        raw.watch.every((app) => typeof app === 'string' && app.trim() !== '')
          ? (raw.watch as string[])
          : DEFAULT_SETTINGS.watch,
      welcomed: raw.welcomed === true,
      scale: SCALES.find((scale) => scale === raw.scale) ?? DEFAULT_SETTINGS.scale,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}
