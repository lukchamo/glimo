import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// The CLI's own logic for installing its runner, exactly as the app uses it.
// @ts-expect-error The CLI is plain JavaScript with no type declarations (zero dependencies).
import * as cliHooks from '../../../packages/cli/bin/hooks.mjs';
import {
  connectedElsewhere,
  type GlimoHooks,
  hasLegacy,
  isConnected,
  type Place,
  runnerPath,
  setConnected,
} from '../src/claude.js';

const hooks = cliHooks as GlimoHooks;
const RUNNER = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'packages',
  'cli',
  'bin',
  'claude-hook.mjs',
);
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));

function sandbox(): Place {
  const home = mkdtempSync(join(tmpdir(), 'glimo-claude-'));
  return {
    launcher: ['node'],
    glimoDir: join(home, '.glimo'),
    runnerSource: RUNNER,
    settingsFile: join(home, '.claude', 'settings.json'),
    vitrina: { url: 'http://127.0.0.1:47821', id: 'vlocal', key: 'gk_local' },
    locale: 'es',
  };
}

const settingsText = (place: Place) =>
  existsSync(place.settingsFile) ? readFileSync(place.settingsFile, 'utf8') : null;

describe('connecting Claude Code', () => {
  const place = sandbox();
  const otherHook = { hooks: [{ type: 'command', command: 'echo hi' }] };

  it('installs the runner beside its options and keeps every other setting', () => {
    mkdirSync(join(place.settingsFile, '..'), { recursive: true });
    writeFileSync(
      place.settingsFile,
      JSON.stringify({ model: 'opus', hooks: { Stop: [otherHook] } }),
    );
    expect(isConnected(settingsText(place), place.glimoDir, 'vlocal')).toBe(false);
    expect(setConnected(place, hooks)).toBe(true);

    expect(readFileSync(runnerPath(place.glimoDir), 'utf8')).toBe(readFileSync(RUNNER, 'utf8'));
    expect(read(join(place.glimoDir, 'hook.json'))).toEqual({
      url: 'http://127.0.0.1:47821',
      id: 'vlocal',
      key: 'gk_local',
      locale: 'es',
      readQuestions: true,
    });
    const saved = read(place.settingsFile);
    expect(saved.model).toBe('opus');
    expect(saved.hooks.Stop).toHaveLength(2);
    expect(saved.hooks.Stop[0]).toEqual(otherHook);
    expect(saved.hooks.Stop[1].hooks[0]).toMatchObject({
      command: 'node',
      args: [runnerPath(place.glimoDir)],
    });
    // The key stays beside the runner, never in Claude Code's settings.
    expect(settingsText(place)).not.toContain('gk_local');
    expect(isConnected(settingsText(place), place.glimoDir, 'vlocal')).toBe(true);
    expect(isConnected(settingsText(place), place.glimoDir, 'vother')).toBe(false);
  });

  it('takes back a runner that reports to another identity of the app, and no other', () => {
    const place = sandbox();
    const ports = [47821, 47822];
    expect(connectedElsewhere(settingsText(place), place.glimoDir, 'vnew', ports)).toBe(false);
    expect(setConnected(place, hooks)).toBe(true);
    // Same app, another identity (its data was copied or reset): the app takes it back.
    expect(connectedElsewhere(settingsText(place), place.glimoDir, 'vnew', ports)).toBe(true);
    // Already this one: nothing to take back.
    expect(connectedElsewhere(settingsText(place), place.glimoDir, 'vlocal', ports)).toBe(false);
    // A runner the CLI pointed at another vitrina (a dev server, a hosted one) stays as it is.
    for (const url of ['http://127.0.0.1:8787', 'https://glimo.dev']) {
      const other = { ...place, vitrina: { ...place.vitrina, url } };
      expect(setConnected(other, hooks)).toBe(true);
      expect(connectedElsewhere(settingsText(other), other.glimoDir, 'vnew', ports)).toBe(false);
    }
  });

  it('writes nothing on a start where nothing changed, and follows a new port', () => {
    const before = statSync(place.settingsFile).mtimeMs;
    const text = settingsText(place);
    expect(setConnected(place, hooks)).toBe(true);
    expect(statSync(place.settingsFile).mtimeMs).toBe(before);
    expect(settingsText(place)).toBe(text);

    setConnected({ ...place, vitrina: { ...place.vitrina, url: 'http://127.0.0.1:47830' } }, hooks);
    expect(read(join(place.glimoDir, 'hook.json')).url).toBe('http://127.0.0.1:47830');
  });

  it('without Node.js, Claude Code starts the app to run it', () => {
    setConnected({ ...place, launcher: ['C:\\Glimo\\Glimo.exe', '--glimo-hook'] }, hooks);
    const saved = read(place.settingsFile);
    expect(saved.hooks.Stop).toHaveLength(2);
    expect(saved.hooks.Stop[1].hooks[0]).toMatchObject({
      command: 'C:\\Glimo\\Glimo.exe',
      args: ['--glimo-hook', runnerPath(place.glimoDir)],
    });
    setConnected(place, hooks);
  });

  it('takes out only what is its own', () => {
    expect(setConnected(place, hooks, true)).toBe(true);
    expect(read(place.settingsFile)).toEqual({ model: 'opus', hooks: { Stop: [otherHook] } });
    expect(existsSync(runnerPath(place.glimoDir))).toBe(false);
    expect(existsSync(join(place.glimoDir, 'hook.json'))).toBe(false);
  });

  it('never takes away a runner the CLI installed for another vitrina', () => {
    const mine = sandbox();
    setConnected({ ...mine, vitrina: { ...mine.vitrina, id: 'vcloud' } }, hooks);
    expect(setConnected(mine, hooks, true)).toBe(true);
    expect(existsSync(runnerPath(mine.glimoDir))).toBe(true);
    expect(read(mine.settingsFile).hooks.Stop).toHaveLength(1);
  });

  it('never overwrites a settings file it cannot read', () => {
    const broken = sandbox();
    mkdirSync(join(broken.settingsFile, '..'), { recursive: true });
    writeFileSync(broken.settingsFile, '{ broken');
    expect(setConnected(broken, hooks)).toBe(false);
    expect(readFileSync(broken.settingsFile, 'utf8')).toBe('{ broken');
    expect(existsSync(broken.glimoDir)).toBe(false);
  });

  it('creates the settings when Claude Code has none yet', () => {
    const fresh = sandbox();
    expect(setConnected(fresh, hooks)).toBe(true);
    expect(isConnected(settingsText(fresh), fresh.glimoDir, 'vlocal')).toBe(true);
  });
});

describe('the hook of the first betas', () => {
  it('is replaced by the runner, so nothing is said twice', () => {
    const place = sandbox();
    const old = {
      hooks: [
        {
          type: 'command',
          command:
            'node "C:\\Users\\me\\AppData\\Local\\Programs\\@glimodesktop\\resources\\hook\\hook.mjs" hook "C:\\Users\\me\\local.json" --locale es --read-questions',
          timeout: 5,
        },
      ],
    };
    mkdirSync(join(place.settingsFile, '..'), { recursive: true });
    writeFileSync(
      place.settingsFile,
      JSON.stringify({ hooks: { Stop: [old], PreCompact: [old], SessionEnd: [old] } }),
    );
    expect(hasLegacy(place.settingsFile, hooks)).toBe(true);
    setConnected(place, hooks);
    expect(hasLegacy(place.settingsFile, hooks)).toBe(false);
    const saved = read(place.settingsFile);
    expect(settingsText(place)).not.toContain('@glimodesktop');
    expect(saved.hooks.PreCompact).toBeUndefined();
    expect(saved.hooks.Stop).toHaveLength(1);
    expect(isConnected(settingsText(place), place.glimoDir, 'vlocal')).toBe(true);
  });
});

describe('connecting Codex', () => {
  it('uses the same runner, told it is Codex, in its own hooks file', () => {
    const claude = sandbox();
    const codex: Place = {
      ...claude,
      app: 'codex',
      settingsFile: join(claude.settingsFile, '..', '..', '.codex', 'hooks.json'),
    };
    expect(setConnected(codex, hooks)).toBe(true);
    const command: string = read(codex.settingsFile).hooks.Stop[0].hooks[0].command;
    expect(command).toContain(runnerPath(codex.glimoDir));
    expect(command).toMatch(/--codex"$/);
    expect(isConnected(settingsText(codex), codex.glimoDir, 'vlocal')).toBe(true);
    expect(existsSync(claude.settingsFile)).toBe(false);
  });

  it('leaves the runner for the other AI when one is taken out', () => {
    const claude = sandbox();
    const codex: Place = {
      ...claude,
      app: 'codex',
      settingsFile: join(claude.settingsFile, '..', '..', '.codex', 'hooks.json'),
    };
    setConnected(claude, hooks);
    setConnected(codex, hooks);
    expect(setConnected({ ...codex, runnerShared: true }, hooks, true)).toBe(true);
    expect(read(codex.settingsFile)).toEqual({});
    expect(existsSync(runnerPath(claude.glimoDir))).toBe(true);
    expect(isConnected(settingsText(claude), claude.glimoDir, 'vlocal')).toBe(true);
  });
});
