// Which vitrina to show, and what the person picked. Pure functions, so they are tested
// without Electron. Only the address is read: the key in .glimo/config.json is never
// touched, because watching does not need it.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export const AVATARS = ['person', 'glim', 'star', 'lighthouse'] as const;
export type Avatar = (typeof AVATARS)[number];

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
  /** The vitrina the person pasted the first time, for an installed app with no project. */
  vitrina: Vitrina | null;
}

export const DEFAULT_SETTINGS: Settings = {
  avatar: 'person',
  onTop: true,
  position: null,
  watch: ['claude'],
  vitrina: null,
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

/**
 * The vitrina in a link the person pasted, like the one "glimo init" prints
 * (https://glimo.dev/v/<id>#k=...). Only the address and the id are kept: the key after
 * the # is dropped, because watching does not need it.
 */
export function parseVitrinaLink(text: string): Vitrina | null {
  let link: URL;
  try {
    link = new URL(text.trim());
  } catch {
    return null;
  }
  const url = httpUrl(link.origin);
  const id = /^\/v\/([^/]+)\/?$/.exec(link.pathname)?.[1];
  return url && id && ID.test(id) ? { url, id } : null;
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
      vitrina:
        raw.vitrina && typeof raw.vitrina === 'object'
          ? parseVitrinaLink(
              `${(raw.vitrina as Partial<Vitrina>).url}/v/${(raw.vitrina as Partial<Vitrina>).id}`,
            )
          : null,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}
