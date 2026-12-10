import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// The CLI's own logic for adding and removing its hooks, exactly as the app uses it.
// @ts-expect-error The CLI is plain JavaScript with no type declarations (zero dependencies).
import { withClaudeHooks } from '../../../packages/cli/bin/glimo.mjs';
import { hookCommand, isConnected, setConnected, type WithHooks } from '../src/claude.js';

const place = {
  node: 'node',
  exe: 'C:\\Program Files\\Glimo\\Glimo.exe',
  hookFile: 'C:\\Users\\me\\AppData\\Local\\Programs\\Glimo\\resources\\hook\\hook.mjs',
  localFile: 'C:\\Users\\me\\AppData\\Roaming\\@glimo\\desktop\\local.json',
  locale: 'es' as const,
};
const withHooks = withClaudeHooks as WithHooks;

describe('hookCommand', () => {
  it('runs the hook with Node.js when there is one, with the app otherwise', () => {
    expect(hookCommand(place)).toBe(
      `node "${place.hookFile}" hook "${place.localFile}" --locale es --read-questions`,
    );
    expect(hookCommand({ ...place, node: null, locale: 'en' })).toBe(
      `"${place.exe}" --glimo-hook "${place.hookFile}" hook "${place.localFile}" --read-questions`,
    );
  });
});

describe('connecting Claude Code', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'glimo-claude-')), 'settings.json');
  const command = hookCommand(place);

  it('adds the hooks and keeps everything else', () => {
    writeFileSync(
      file,
      JSON.stringify({
        model: 'opus',
        hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo hi' }] }] },
      }),
    );
    expect(isConnected(readFileSync(file, 'utf8'), place.hookFile)).toBe(false);
    expect(setConnected(file, command, withHooks)).toBe(true);
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    expect(saved.model).toBe('opus');
    expect(saved.hooks.Stop).toHaveLength(2);
    expect(saved.hooks.PreToolUse[0].hooks[0].command).toBe(command);
    expect(isConnected(readFileSync(file, 'utf8'), place.hookFile)).toBe(true);
  });

  it('adds the moments a newer version listens to, and leaves the file alone otherwise', () => {
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    delete saved.hooks.StopFailure;
    writeFileSync(file, JSON.stringify(saved, null, 2));
    expect(setConnected(file, command, withHooks)).toBe(true);
    const text = readFileSync(file, 'utf8');
    expect(JSON.parse(text).hooks.StopFailure).toHaveLength(1);
    const before = statSync(file).mtimeMs;
    expect(setConnected(file, command, withHooks)).toBe(true);
    expect(statSync(file).mtimeMs).toBe(before);
    expect(readFileSync(file, 'utf8')).toBe(text);
  });

  it('takes out only its own hooks', () => {
    expect(setConnected(file, command, withHooks, true)).toBe(true);
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    expect(saved).toEqual({
      model: 'opus',
      hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo hi' }] }] },
    });
  });

  it('never overwrites a settings file it cannot read', () => {
    writeFileSync(file, '{ broken');
    expect(setConnected(file, command, withHooks)).toBe(false);
    expect(readFileSync(file, 'utf8')).toBe('{ broken');
  });

  it('creates the file when Claude Code has none yet', () => {
    const fresh = join(mkdtempSync(join(tmpdir(), 'glimo-claude-')), 'nested', 'settings.json');
    expect(setConnected(fresh, command, withHooks)).toBe(true);
    expect(isConnected(readFileSync(fresh, 'utf8'), place.hookFile)).toBe(true);
  });
});
