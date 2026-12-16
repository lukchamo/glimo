import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// The runner's own naming, exactly as the app uses it.
// @ts-expect-error The CLI is plain JavaScript with no type declarations (zero dependencies).
import * as runner from '../../../packages/cli/bin/claude-hook.mjs';
import { openSessions, parseSession, type Runner, seedStatuses } from '../src/sessions.js';

const SESSION = '49512c51-57c0-413e-9b6e-672829d87c51';
const alive = () => true;
const file = (fields: Record<string, unknown>) =>
  JSON.stringify({
    pid: 3160,
    sessionId: SESSION,
    cwd: 'C:\\proyectos\\glimo',
    kind: 'interactive',
    status: 'idle',
    name: 'A title that must never leave',
    ...fields,
  });

describe('Claude Code sessions already open when Glimo starts', () => {
  it('reads only the folder and whether it is busy', () => {
    expect(parseSession(file({ status: 'busy' }), alive)).toEqual({
      sessionId: SESSION,
      cwd: 'C:\\proyectos\\glimo',
      busy: true,
    });
    expect(parseSession(file({}), alive)?.busy).toBe(false);
  });

  it('skips closed sessions, one-off runs and anything it does not understand', () => {
    expect(parseSession(file({}), () => false)).toBeNull();
    expect(parseSession(file({ kind: 'print' }), alive)).toBeNull();
    expect(parseSession('{"pid":"3160"}', alive)).toBeNull();
    expect(parseSession('not json', alive)).toBeNull();
    expect(parseSession(null, alive)).toBeNull();
  });

  it('lists the session files of a folder, and none when there is no folder', () => {
    const dir = mkdtempSync(join(tmpdir(), 'glimo-sessions-'));
    writeFileSync(join(dir, '3160.json'), file({ status: 'busy' }));
    writeFileSync(join(dir, '3160.abc.key'), 'secret');
    mkdirSync(join(dir, 'other'));
    expect(openSessions(dir, alive)).toHaveLength(1);
    expect(openSessions(join(dir, 'missing'), alive)).toEqual([]);
  });

  it('names each session as its hooks do, so the next hook takes over', () => {
    const glimoDir = mkdtempSync(join(tmpdir(), 'glimo-dir-'));
    writeFileSync(join(glimoDir, 'hook.json'), JSON.stringify({ locale: 'es' }));
    const sessions = [
      { sessionId: SESSION, cwd: 'C:\\proyectos\\glimo', busy: true },
      { sessionId: '7412b549-0000', cwd: 'C:\\proyectos\\glimo', busy: false },
    ];
    const [busy, ready] = seedStatuses(sessions, runner as Runner, glimoDir, new Set());
    const fromHook = runner.agentFor({ session_id: SESSION, cwd: 'C:\\proyectos\\glimo' }, {}, {});
    expect(busy).toMatchObject({ agent: fromHook, state: 'working', say: 'Trabajando' });
    expect(ready).toMatchObject({ state: 'idle', say: 'Listo cuando quieras' });
    expect(JSON.stringify([busy, ready])).not.toContain('A title');
  });

  it('leaves alone a session whose hook already spoke', () => {
    const known = new Set([
      runner.agentFor({ session_id: SESSION, cwd: 'C:\\proyectos\\glimo' }, {}, {}).id,
    ]);
    const sessions = [{ sessionId: SESSION, cwd: 'C:\\proyectos\\glimo', busy: true }];
    expect(seedStatuses(sessions, runner as Runner, tmpdir(), known)).toEqual([]);
  });
});
