// Connecting Claude Code: one click in the app does what "glimo hooks install --global"
// does, pointed at the vitrina inside the app. The glimo runner goes to ~/.glimo/hook.mjs
// with what it needs beside it (hook.json), and Claude Code's personal settings
// (~/.claude/settings.json) run it on each moment of its work, in every project. Never your
// prompt, files or answers: only the moment, the kind of tool and, when a turn ends with a
// question for you, that one line. One click takes it all out again, leaving the rest of
// your settings as they were.

import { execFile } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

type Settings = Record<string, unknown>;

/** The CLI's own way of handling its hooks (packages/cli/bin/hooks.mjs), as the app uses it. */
export interface GlimoHooks {
  hookEntries(runner: string, options?: { launcher?: string[] }): Settings;
  codexEntries(runner: string, options?: { launcher?: string[] }): Settings;
  mergeHooks(settings: Settings, entries: Settings): Settings;
  withoutOurs(settings: Settings): Settings;
  withoutLegacy(settings: Settings): Settings;
}

export interface Place {
  /** How Claude Code starts the runner: ["node"], or the app itself when there is no Node.js. */
  launcher: string[];
  /** ~/.glimo: where the runner and its hook.json live. */
  glimoDir: string;
  /** The runner as shipped with the app (resources/hook/claude-hook.mjs). */
  runnerSource: string;
  /** Claude Code's personal settings, or Codex's hooks.json. */
  settingsFile: string;
  /** Whose settings these are. Claude Code when left out. */
  app?: 'claude' | 'codex';
  /** Another AI still runs the runner: taking this one out leaves it in place. */
  runnerShared?: boolean;
  /** The vitrina inside the app. */
  vitrina: { url: string; id: string; key: string };
  locale: 'en' | 'es';
}

/** Where the runner goes. Forward slashes work for Node.js everywhere and need no escaping. */
export const runnerPath = (glimoDir: string): string =>
  join(glimoDir, 'hook.mjs').replace(/\\/g, '/');

/** What the runner reads beside itself: the app's vitrina, its language, and the question. */
export function runnerOptions(place: Place) {
  return {
    ...place.vitrina,
    ...(place.locale === 'es' ? { locale: 'es' } : {}),
    readQuestions: true,
  };
}

function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as unknown;
  } catch {
    return null;
  }
}

/** The settings, {} when there are none yet, or null when the file is not a JSON object. */
function readSettings(file: string): Settings | null {
  if (!existsSync(file)) return {};
  const value = readJson(file);
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Settings) : null;
}

/** Writes a file only when its content changes, so a start with nothing new touches nothing. */
function writeIfChanged(file: string, text: string, mode?: number): void {
  if (existsSync(file) && readFileSync(file, 'utf8') === text) return;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  // writeFileSync applies a mode only to a new file: the key must stay private either way.
  if (mode !== undefined) chmodSync(file, mode);
}

/** Whether the runner of ~/.glimo reports to this vitrina (and not to one of the CLI's). */
const runnerIsOurs = (glimoDir: string, id: string): boolean =>
  (readJson(join(glimoDir, 'hook.json')) as { id?: unknown } | null)?.id === id;

/** Whether Claude Code runs the runner, and the runner reports to the vitrina inside the app. */
export function isConnected(settingsText: string | null, glimoDir: string, id: string): boolean {
  return (
    !!settingsText && settingsText.includes(runnerPath(glimoDir)) && runnerIsOurs(glimoDir, id)
  );
}

/**
 * Whether Claude Code runs the runner, but the runner reports to another vitrina inside a Glimo
 * app on this computer (127.0.0.1, at one of the app's own ports): one that started with
 * another identity, for example from another copy of the app's data. That runner is the app's,
 * so the app takes it back. A runner the CLI pointed at any other vitrina is left alone.
 */
export function connectedElsewhere(
  settingsText: string | null,
  glimoDir: string,
  id: string,
  ports: readonly number[],
): boolean {
  if (!settingsText?.includes(runnerPath(glimoDir))) return false;
  const runner = readJson(join(glimoDir, 'hook.json')) as { id?: unknown; url?: unknown } | null;
  if (!runner || runner.id === id || typeof runner.url !== 'string') return false;
  const at = /^http:\/\/127\.0\.0\.1:(\d+)$/.exec(runner.url);
  return !!at && ports.includes(Number(at[1]));
}

/**
 * Whether the settings still run the hook of the first betas. The app replaces it with the
 * runner on its own when it starts: both at once would say everything twice.
 */
export function hasLegacy(settingsFile: string, hooks: GlimoHooks): boolean {
  const settings = readSettings(settingsFile);
  return !!settings && JSON.stringify(hooks.withoutLegacy(settings)) !== JSON.stringify(settings);
}

/**
 * Connects (or disconnects) Claude Code. False when the settings file is there but is not
 * valid JSON: then nothing at all is touched. When everything is already as it should be,
 * nothing is written, so the app can call this on every start to bring the runner, its
 * moments and the vitrina's port up to date.
 */
export function setConnected(place: Place, hooks: GlimoHooks, remove = false): boolean {
  const settings = readSettings(place.settingsFile);
  if (!settings) return false;
  const before = `${JSON.stringify(settings, null, 2)}\n`;

  if (remove) {
    // A runner that reports to a vitrina of the CLI's ("glimo hooks install --global") is
    // not the app's to take away: only the old hooks go then.
    const ours = runnerIsOurs(place.glimoDir, place.vitrina.id);
    const kept = hooks.withoutLegacy(settings);
    const next = `${JSON.stringify(ours ? hooks.withoutOurs(kept) : kept, null, 2)}\n`;
    if (existsSync(place.settingsFile) && next !== before) {
      writeFileSync(place.settingsFile, next);
    }
    if (ours && !place.runnerShared) {
      for (const name of ['hook.mjs', 'hook.json']) {
        rmSync(join(place.glimoDir, name), { force: true });
      }
    }
    return true;
  }

  // The runner and what it reads, first: the settings only point at it.
  writeIfChanged(join(place.glimoDir, '.gitignore'), '*\n');
  writeIfChanged(runnerPath(place.glimoDir), readFileSync(place.runnerSource, 'utf8'));
  writeIfChanged(
    join(place.glimoDir, 'hook.json'),
    `${JSON.stringify(runnerOptions(place), null, 2)}\n`,
    0o600,
  );
  const entries = (place.app === 'codex' ? hooks.codexEntries : hooks.hookEntries)(
    runnerPath(place.glimoDir),
    { launcher: place.launcher },
  );
  const next = `${JSON.stringify(hooks.mergeHooks(settings, entries), null, 2)}\n`;
  if (!existsSync(place.settingsFile) || next !== before) {
    mkdirSync(dirname(place.settingsFile), { recursive: true });
    writeFileSync(place.settingsFile, next);
  }
  return true;
}

/** "node" when Node.js 20 or newer (what the runner needs) answers on this computer, else null. */
export function findNode(): Promise<string | null> {
  return new Promise((resolve) => {
    execFile('node', ['--version'], { timeout: 4000, windowsHide: true }, (error, stdout) => {
      const major = Number(/^v(\d+)/.exec(String(stdout).trim())?.[1]);
      resolve(!error && major >= 20 ? 'node' : null);
    });
  });
}
