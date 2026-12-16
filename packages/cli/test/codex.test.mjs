// Codex runs the same runner as Claude Code, told with --codex. Its hooks have the same
// names and almost the same fields; these tests cover what differs.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { agentFor, closingQuestion, statusFor, toolKind } from '../bin/claude-hook.mjs';
import { codexEntries, commandLine, isOurs, mergeHooks, withoutOurs } from '../bin/hooks.mjs';

const RUNNER = 'C:/Users/me/.glimo/hook.mjs';
const session = { session_id: 'ab12cd34-0000', cwd: 'C:\\proyectos\\Tienda' };

describe('Codex', () => {
  it('gets its own glim, named after Codex and the folder', () => {
    expect(agentFor(session, { app: 'codex' }, { CLAUDE_PROJECT_DIR: 'C:\\other' })).toEqual({
      id: 'cx-tienda-ab12',
      name: 'Codex · Tienda',
    });
    expect(agentFor(session, {}, {}).id).toBe('cc-tienda-ab12');
  });

  it('knows its tools: a patch is editing, a command is the terminal', () => {
    expect(toolKind('apply_patch')).toBe('code-editor');
    expect(toolKind('exec_command')).toBe('terminal');
    expect(toolKind('spawn_agent')).toBe('subagent-call');
    expect(statusFor({ hook_event_name: 'PreToolUse', tool_name: 'apply_patch' })).toMatchObject({
      state: 'working',
      tools: ['code-editor'],
    });
  });

  it('rests when a turn is interrupted, though it sends no reason', () => {
    expect(statusFor({ hook_event_name: 'Interrupt', turn_id: 't1' })).toMatchObject({
      state: 'idle',
      say: 'Stopped before finishing',
    });
  });

  it('asks the question its last message closes with', () => {
    const stop = {
      hook_event_name: 'Stop',
      transcript_path: null,
      last_assistant_message: 'Listo, ya quedó.\n\n¿Lo subo?',
    };
    expect(closingQuestion(stop, { readQuestions: true })).toBe('¿Lo subo?');
    expect(closingQuestion(stop, { readQuestions: false })).toBeNull();
    const code = { ...stop, last_assistant_message: '¿Borro C:\\temp\\x?' };
    expect(closingQuestion(code, { readQuestions: true })).toBeNull();
  });

  it('quotes the command for Windows and for a POSIX shell', () => {
    const parts = ['C:/Program Files/nodejs/node.exe', "C:/Users/ñ--o'k/.glimo/hook.mjs"];
    expect(commandLine(parts, 'win32')).toBe(
      `cmd /c call "C:/Program Files/nodejs/node.exe" "C:/Users/ñ--o'k/.glimo/hook.mjs"`,
    );
    expect(commandLine(['node', parts[1]], 'win32')).toBe(`node "${parts[1]}"`);
    expect(commandLine(['/bin/node', '/home/$me/"x"/hook.mjs'], 'linux')).toBe(
      '"/bin/node" "/home/\\$me/\\"x\\"/hook.mjs"',
    );
  });

  it('a POSIX shell gets the exact path back', () => {
    if (process.platform === 'win32') return;
    const odd = '/tmp/a $b `c` "d" \'e\'\\f';
    const out = spawnSync('/bin/sh', ['-c', `printf %s ${commandLine([odd], 'linux')}`]);
    expect(String(out.stdout)).toBe(odd);
  });

  // Codex runs hooks with PowerShell or cmd.exe. A line only one of them understands fails
  // without a word, and the glim never shows up.
  it.runIf(process.platform === 'win32')(
    'runs in PowerShell and in cmd.exe, and the hook gets its input',
    () => {
      const dir = mkdtempSync(join(tmpdir(), "glimo ñ o'k "));
      try {
        const script = join(dir, 'hook.mjs').replace(/\\/g, '/');
        writeFileSync(
          script,
          "let d = ''; process.stdin.on('data', (c) => { d += c; }).on('end', () => console.log(JSON.stringify([d, process.argv[2]])));",
        );
        for (const launcher of ['node', process.execPath]) {
          const line = commandLine([launcher, script, '--codex'], 'win32');
          const shells = [
            spawnSync('powershell.exe', ['-NoProfile', '-Command', line], { input: '{"a":1}' }),
            spawnSync('cmd.exe', ['/C', `"${line}"`], {
              input: '{"a":1}',
              windowsVerbatimArguments: true,
            }),
          ];
          for (const out of shells) {
            expect(String(out.stderr)).toBe('');
            expect(JSON.parse(String(out.stdout))).toEqual(['{"a":1}', '--codex']);
          }
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    30_000,
  );

  it('registers background hooks, with short ones where Codex allows only 3 seconds', () => {
    const entries = codexEntries(RUNNER, { launcher: ['node'], platform: 'win32' });
    expect(Object.keys(entries)).toEqual([
      'SessionStart',
      'UserPromptSubmit',
      'PreToolUse',
      'PermissionRequest',
      'Stop',
      'Interrupt',
      'SessionEnd',
    ]);
    const [handler] = entries.Stop[0].hooks;
    expect(handler).toEqual({
      type: 'command',
      command: `node "${RUNNER}" "--codex"`,
      async: true,
    });
    expect(entries.Interrupt[0].hooks[0].timeout).toBeLessThanOrEqual(3);
    expect(entries.SessionEnd[0].hooks[0].timeout).toBeLessThanOrEqual(3);
    expect(entries.SessionStart[0].matcher).not.toContain('compact');
  });

  it('is recognised as ours, so it can be updated and taken out without touching others', () => {
    const other = { type: 'command', command: 'echo hi' };
    const file = { hooks: { Stop: [{ hooks: [other] }] } };
    const merged = mergeHooks(file, codexEntries(RUNNER, { platform: 'win32' }));
    expect(merged.hooks.Stop).toHaveLength(2);
    expect(isOurs(merged.hooks.Stop[1].hooks[0])).toBe(true);
    const again = mergeHooks(merged, codexEntries(RUNNER, { platform: 'win32' }));
    expect(again).toEqual(merged);
    expect(withoutOurs(merged)).toEqual(file);
  });
});
