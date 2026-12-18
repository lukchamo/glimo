import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// The runner's own naming, exactly as the app uses it.
// @ts-expect-error The CLI is plain JavaScript with no type declarations (zero dependencies).
import * as runner from '../../../packages/cli/bin/claude-hook.mjs';
import {
  openSessions,
  parseSession,
  type Runner,
  seedStatuses,
  sessionAction,
} from '../src/sessions.js';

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
      pid: 3160,
      busy: true,
    });
    expect(parseSession(file({}), alive)?.busy).toBe(false);
    expect(parseSession(file({ kind: undefined }), alive)?.sessionId).toBe(SESSION);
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
      { sessionId: SESSION, cwd: 'C:\\proyectos\\glimo', pid: 3160, busy: true },
      { sessionId: '7412b549-0000', cwd: 'C:\\proyectos\\glimo', pid: 3161, busy: false },
    ];
    const [busy, ready] = seedStatuses(sessions, runner as Runner, glimoDir, new Set());
    const fromHook = runner.agentFor({ session_id: SESSION, cwd: 'C:\\proyectos\\glimo' }, {}, {});
    expect(runner.phraseVariants('es').tool).toContain(busy?.say);
    expect(runner.phraseVariants('es').start).toContain(ready?.say);
    expect(busy).toMatchObject({ agent: fromHook, state: 'working' });
    expect(ready).toMatchObject({ state: 'idle' });
    expect(JSON.stringify([busy, ready])).not.toContain('A title');
  });

  it('leaves alone a session whose hook already spoke', () => {
    const known = new Set([
      runner.agentFor({ session_id: SESSION, cwd: 'C:\\proyectos\\glimo' }, {}, {}).id,
    ]);
    const sessions = [{ sessionId: SESSION, cwd: 'C:\\proyectos\\glimo', pid: 3160, busy: true }];
    expect(seedStatuses(sessions, runner as Runner, tmpdir(), known)).toEqual([]);
  });

  it('decides only real busy transitions and removes closed sessions', () => {
    const idle = { sessionId: SESSION, cwd: 'C:\\proyectos\\glimo', pid: 3160, busy: false };
    const busy = { ...idle, busy: true };
    expect(sessionAction(null, idle)).toBeNull();
    expect(sessionAction(null, busy)).toBe('working');
    expect(sessionAction(false, idle)).toBeNull();
    expect(sessionAction(false, busy)).toBe('working');
    expect(sessionAction(true, idle)).toBe('done');
    expect(sessionAction(true, idle, 'Which option?')).toBe('waiting');
    expect(sessionAction(true, null)).toBe('remove');
  });

  it('treats unknown status as idle and rejects dead or non-interactive pids', () => {
    expect(parseSession(file({ status: 'mystery' }), alive)?.busy).toBe(false);
    expect(parseSession(file({ kind: 'print' }), alive)).toBeNull();
    expect(parseSession(file({}), () => false)).toBeNull();
  });
});
