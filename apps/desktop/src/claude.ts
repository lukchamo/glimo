// Connecting Claude Code: one click in the app adds Glimo's hooks to your personal Claude
// Code settings (~/.claude/settings.json), so every project shows on your desktop. The
// hooks are the glimo CLI's own (same events, same statuses, never your prompt, files or
// answers); they just point at the app. One click takes them out again, leaving the rest
// of your settings as they were.

import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export type WithHooks = (
  settings: Record<string, unknown>,
  command: string,
  options?: { remove?: boolean },
) => Record<string, unknown>;

export interface HookPlace {
  /** Node.js, when this computer has it: fastest. Otherwise the app itself runs the hook. */
  node: string | null;
  /** The app's own executable, for when there is no Node.js. */
  exe: string;
  /** apps/desktop/hook/hook.mjs, as installed. */
  hookFile: string;
  /** The app's local.json: where the vitrina inside the app listens, and its key. */
  localFile: string;
  locale: 'en' | 'es';
}

/** The command Claude Code runs for each moment. The CLI recognises it by "glimo" and " hook". */
export function hookCommand(place: HookPlace): string {
  const flags = `${place.locale === 'es' ? ' --locale es' : ''} --read-questions`;
  const target = `"${place.hookFile}" hook "${place.localFile}"${flags}`;
  return place.node ? `${place.node} ${target}` : `"${place.exe}" --glimo-hook ${target}`;
}

/** Whether these settings already run this app's hook. */
export function isConnected(settingsText: string | null, hookFile: string): boolean {
  return !!settingsText && settingsText.includes(JSON.stringify(hookFile).slice(1, -1));
}

function readSettings(file: string): Record<string, unknown> | null {
  if (!existsSync(file)) return {};
  try {
    const value = JSON.parse(readFileSync(file, 'utf8')) as unknown;
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * Adds (or removes) the hooks in Claude Code's settings file. False when the file is there
 * but is not valid JSON: then it is left untouched, never overwritten. When the hooks are
 * already as they should be the file is not written at all, so the app can call this on
 * every start to add the moments a newer version listens to.
 */
export function setConnected(
  file: string,
  command: string,
  withHooks: WithHooks,
  remove = false,
): boolean {
  const settings = readSettings(file);
  if (!settings) return false;
  const next = `${JSON.stringify(withHooks(settings, command, { remove }), null, 2)}\n`;
  if (existsSync(file) && next === `${JSON.stringify(settings, null, 2)}\n`) return true;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, next);
  return true;
}

/** "node" when Node.js 20 or newer (what the CLI needs) answers on this computer, else null. */
export function findNode(): Promise<string | null> {
  return new Promise((resolve) => {
    execFile('node', ['--version'], { timeout: 4000, windowsHide: true }, (error, stdout) => {
      const major = Number(/^v(\d+)/.exec(String(stdout).trim())?.[1]);
      resolve(!error && major >= 20 ? 'node' : null);
    });
  });
}
