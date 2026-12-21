// What the runner learned from the desktop app: Spanish, the closing question, running
// out of usage, the tool's kind for the glim's gestures, and taking the place of the old
// "glimo hook" hooks so nothing is said twice.

import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  closingQuestion,
  lastQuestion,
  loadSettings,
  phrasesFor,
  phraseVariants,
  safeQuestion,
  statusAtEnd,
  statusFor,
  toolKind,
  toolPhrase,
} from '../bin/claude-hook.mjs';
import { hookEntries, isLegacy, mergeHooks, withoutLegacy } from '../bin/hooks.mjs';

const event = (hook_event_name, extra = {}) => ({ hook_event_name, ...extra });

describe('speaking Spanish', () => {
  it('says every moment in Spanish, as the AI itself', () => {
    const es = { locale: 'es' };
    expect(statusFor(event('UserPromptSubmit'), es).say).toBe('Pensando en lo que me pediste');
    expect(statusFor(event('Stop'), es).say).toBe('Terminé, te toca');
    expect(statusFor(event('PreToolUse', { tool_name: 'Edit' }), es).say).toBe('Editando archivos');
    expect(toolPhrase('mcp__gmail__send', 'es')).toBe('Usando las herramientas de gmail');
    // An unknown locale is English.
    expect(statusFor(event('Stop'), { locale: 'fr' }).say).toBe('Finished its turn');
  });

  it('keeps a fixed bilingual list of short, distinct variants', () => {
    for (const locale of ['en', 'es']) {
      const variants = phraseVariants(locale);
      for (const [key, value] of Object.entries(variants)) {
        if (key === 'allow' || key === 'deny') continue;
        const list = key === 'mcp' ? value('server') : value;
        expect(list.length, `${locale}.${key}`).toBeGreaterThanOrEqual(3);
        expect(new Set(list).size, `${locale}.${key} duplicates`).toBe(list.length);
        expect(
          list.every((line) => line.length <= 120 && !/[\p{Extended_Pictographic}]/u.test(line)),
        ).toBe(true);
      }
      const first = phrasesFor(locale);
      for (const [key, value] of Object.entries(variants)) {
        if (key === 'mcp') expect(typeof first[key]).toBe('function');
        else if (key !== 'allow' && key !== 'deny') expect(first[key]).toBe(value[0]);
      }
    }
  });

  it('reads the locale and --read-questions from hook.json or the environment', () => {
    const dir = mkdtempSync(join(tmpdir(), 'glimo-runner-'));
    writeFileSync(join(dir, 'hook.json'), JSON.stringify({ locale: 'es', readQuestions: true }));
    expect(loadSettings(dir, {})).toMatchObject({ locale: 'es', readQuestions: true });
    expect(loadSettings(dir, { GLIMO_LOCALE: 'en' }).locale).toBe('en');
    rmSync(dir, { recursive: true, force: true });
  });
});

describe('the tool kind, for the glim’s gestures', () => {
  it('sends a kind of tool, never what the tool did', () => {
    const edit = statusFor(
      event('PreToolUse', { tool_name: 'Edit', tool_input: { file_path: '/x/secret.ts' } }),
    );
    expect(edit.tools).toEqual(['code-editor']);
    expect(JSON.stringify(edit)).not.toContain('secret');
    expect(toolKind('Bash')).toBe('terminal');
    expect(toolKind('WebSearch')).toBe('web-search');
    expect(toolKind('mcp__My Mail__send')).toBe('my-mail');
    expect(toolKind('SomethingNew')).toBeNull();
    expect(statusFor(event('PreToolUse', { tool_name: 'SomethingNew' }))).not.toHaveProperty(
      'tools',
    );
  });
});

describe('closing a turn with work in the background', () => {
  const running = (extra) => ({ id: '1', type: 'shell', status: 'running', ...extra });
  const stop = (...background_tasks) => statusFor(event('Stop', { background_tasks }));

  it('is still at it, and never says what is running', () => {
    const status = stop(running({ command: 'codex exec secret', description: 'secret' }));
    expect(status).toMatchObject({ state: 'working', reason: 'background' });
    expect(JSON.stringify(status)).not.toContain('secret');
    expect(stop(running({ type: 'subagent' })).state).toBe('working');
  });

  it('keeps a closing question for the real end while background work runs', async () => {
    const question = {
      ...event('Stop', {
        background_tasks: [running({ command: 'codex exec' })],
        last_assistant_message: 'Should I continue?',
      }),
    };
    const settings = { readQuestions: true };
    await expect(statusAtEnd(question, settings)).resolves.toMatchObject({
      state: 'working',
      reason: 'background',
    });
    await expect(
      statusAtEnd({ ...question, background_tasks: [] }, settings),
    ).resolves.toMatchObject({
      state: 'waiting',
      reason: 'input-required',
      say: 'Should I continue?',
    });
  });

  it('is done when nothing is left, or only something that never ends', () => {
    expect(statusFor(event('Stop')).state).toBe('done');
    expect(stop().state).toBe('done');
    expect(stop(running({ status: 'completed', command: 'build' })).state).toBe('done');
    expect(stop(running({ command: 'pnpm dev' })).state).toBe('done');
    expect(stop(running({ command: 'tail -f app.log' })).state).toBe('done');
    // A page served by hand, from a script with no telling name.
    expect(stop(running({ command: 'python -m http.server 8000' })).state).toBe('done');
    expect(
      stop(running({ command: 'node -e "require(\'http\').createServer(f).listen(1)"' })).state,
    ).toBe('done');
    // A path is not a server.
    expect(stop(running({ command: 'codex exec - 2>/dev/null' })).state).toBe('working');
    expect(stop(running({ command: 'pnpm build | tail -5' })).state).toBe('working');
    expect(stop(running({ command: 'pnpm dev' }), running({ command: 'pnpm test' })).state).toBe(
      'working',
    );
  });
});

describe('running out of usage', () => {
  it('is an empty battery until the limit resets, and never says the error', () => {
    const limit = statusFor(
      event('StopFailure', { error: 'rate_limit', error_details: '429 secret' }),
      { locale: 'es' },
    );
    expect(limit).toMatchObject({ state: 'tired', reason: 'rate-limited' });
    expect(limit.say).toContain('Vuelvo cuando se reinicie tu límite');
    expect(JSON.stringify(limit)).not.toContain('429');

    const notify = (notification_type) =>
      statusFor(event('Notification', { notification_type, message: 'x' }));
    expect(notify('quota_auto_resume_disabled')).toMatchObject({ state: 'tired' });
    expect(notify('quota_auto_resume_fired')).toMatchObject({ state: 'working' });
    expect(notify('quota_auto_resume_stale')).toBeNull();
  });

  it('listens to those notifications', () => {
    const matcher = hookEntries('/h/.glimo/hook.mjs').Notification[0].matcher;
    expect(matcher).toContain('quota_auto_resume_fired');
    expect(matcher).toContain('quota_auto_resume_disabled');
    expect(matcher).toContain('permission_prompt');
  });
});

describe('the closing question', () => {
  const sandbox = mkdtempSync(join(tmpdir(), 'glimo-question-'));
  afterAll(() => rmSync(sandbox, { recursive: true, force: true }));

  const line = (entry) => JSON.stringify(entry);
  const said = (text) =>
    line({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
  const typed = (text) => line({ type: 'user', message: { content: text } });
  const toolResult = line({
    type: 'user',
    message: { content: [{ type: 'tool_result', content: 'x' }] },
  });

  it('finds the question the last turn closes with', () => {
    expect(lastQuestion([typed('hola'), said('Listo.\n\n¿Hago el commit?')])).toBe(
      '¿Hago el commit?',
    );
    const boxed = line({
      type: 'assistant',
      message: { content: [{ type: 'tool_use', name: 'wrap_up', input: { ask: '¿Lo subo?' } }] },
    });
    expect(lastQuestion([typed('hola'), boxed, toolResult, said('Hecho.')])).toBe('¿Lo subo?');
  });

  it('ignores older turns, quoted questions and the inner work of helpers', () => {
    expect(lastQuestion([said('¿Sigo?'), typed('sí'), said('Hecho.')])).toBeNull();
    expect(lastQuestion([typed('x'), said('Te pregunté "¿Sigo?" antes.')])).toBeNull();
    const helper = line({
      type: 'assistant',
      isSidechain: true,
      message: { content: [{ type: 'text', text: '¿Yo?' }] },
    });
    expect(lastQuestion([typed('x'), said('Hecho.'), helper])).toBeNull();
  });

  it('never lets out anything that looks like code, a path, an address or a secret', () => {
    expect(safeQuestion('¿Lo **subo** a tu fork?')).toBe('¿Lo subo a tu fork?');
    for (const unsafe of [
      '¿Borro /src/app/x.ts?',
      '¿Uso la llave gk_abc?',
      '¿Abro https://glimo.dev?',
      '¿Cambio el token?',
      `¿${'muy largo '.repeat(20)}?`,
    ]) {
      expect(safeQuestion(unsafe)).toBeNull();
    }
  });

  it('reads the conversation only when asked to, and only when a turn ends', () => {
    const transcript = join(sandbox, 'talk.jsonl');
    writeFileSync(transcript, `${typed('hola')}\n${said('Listo.\n\n¿Lo subo?')}\n`);
    const stop = event('Stop', { transcript_path: transcript });
    expect(closingQuestion(stop, { readQuestions: true })).toBe('¿Lo subo?');
    expect(closingQuestion(stop, { readQuestions: false })).toBeNull();
    expect(
      closingQuestion(event('PreToolUse', { transcript_path: transcript }), {
        readQuestions: true,
      }),
    ).toBeNull();
  });

  it('retries when the final transcript entries arrive just after Stop', async () => {
    const transcript = join(sandbox, 'late-talk.jsonl');
    writeFileSync(transcript, `${typed('hola')}\n`);
    const appended = [
      line({
        type: 'assistant',
        message: { content: [{ type: 'tool_use', name: 'wrap_up', input: { ask: '¿Lo subo?' } }] },
      }),
      toolResult,
      line({
        type: 'assistant',
        message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Hecho.' }] },
      }),
    ].join('\n');
    setTimeout(() => appendFileSync(transcript, `${appended}\n`), 50);
    await expect(
      statusAtEnd(event('Stop', { transcript_path: transcript }), { readQuestions: true }),
    ).resolves.toMatchObject({ state: 'waiting', say: '¿Lo subo?' });
  });

  it('does not wait when the transcript has a final non-question response', async () => {
    const transcript = join(sandbox, 'final-talk.jsonl');
    writeFileSync(
      transcript,
      `${typed('hola')}\n${line({
        type: 'assistant',
        message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Hecho.' }] },
      })}\n`,
    );
    const started = Date.now();
    await expect(
      statusAtEnd(event('Stop', { transcript_path: transcript }), { readQuestions: true }),
    ).resolves.toMatchObject({ state: 'done' });
    expect(Date.now() - started).toBeLessThan(150);
  });

  it('asks the question left with "glimo ask", once, and forgets it when a turn starts', async () => {
    const root = join(sandbox, 'project');
    mkdirSync(join(root, '.glimo'), { recursive: true });
    const file = join(root, '.glimo', 'ask.json');
    writeFileSync(file, JSON.stringify({ say: '¿Hago el commit?' }));
    expect(closingQuestion(event('Stop'), { root })).toBe('¿Hago el commit?');
    expect(closingQuestion(event('Stop'), { root })).toBeNull();

    writeFileSync(file, JSON.stringify({ say: '¿Sigo?' }));
    expect(closingQuestion(event('UserPromptSubmit'), { root })).toBeNull();
    expect(closingQuestion(event('Stop'), { root })).toBeNull();
  });
});

describe('taking the place of the old hooks', () => {
  const old = (command) => ({ hooks: [{ type: 'command', command, timeout: 5 }] });
  const cli = 'node "C:\\proyectos\\glimo\\packages\\cli\\bin\\glimo.mjs" hook --locale es';
  const app =
    'node "C:\\Users\\a\\AppData\\Local\\Programs\\@glimodesktop\\resources\\hook\\hook.mjs" hook "C:\\Users\\a\\local.json" --read-questions';
  const exe = '"C:\\Glimo\\Glimo.exe" --glimo-hook "C:\\Glimo\\resources\\hook\\hook.mjs" hook "x"';

  it('recognises the old "glimo hook" commands and nothing else', () => {
    for (const command of [cli, app, exe]) {
      expect(isLegacy({ type: 'command', command })).toBe(true);
    }
    for (const command of ['echo hook', 'node lint.mjs', 'node "/x/glimo.mjs" hooks install']) {
      expect(isLegacy({ type: 'command', command })).toBe(false);
    }
    expect(isLegacy({ type: 'command', command: 'node', args: ['/h/.glimo/hook.mjs'] })).toBe(
      false,
    );
  });

  it('installing removes them, and keeps every other hook', () => {
    const mine = { matcher: 'Bash', hooks: [{ type: 'command', command: 'echo hi' }] };
    const settings = {
      model: 'x',
      hooks: { PreToolUse: [mine, old(cli)], Stop: [old(app)], PreCompact: [old(app)] },
    };
    const next = mergeHooks(settings, hookEntries('/h/.glimo/hook.mjs'));
    expect(JSON.stringify(next)).not.toContain('glimo.mjs');
    expect(JSON.stringify(next)).not.toContain('@glimodesktop');
    expect(next.hooks.PreCompact).toBeUndefined();
    expect(next.hooks.PreToolUse[0]).toEqual(mine);
    expect(next.hooks.Stop).toHaveLength(1);
    expect(withoutLegacy(settings)).toEqual({ model: 'x', hooks: { PreToolUse: [mine] } });
  });

  it('runs without Node.js through another launcher, still recognised as ours', () => {
    const entries = hookEntries('/h/.glimo/hook.mjs', {
      launcher: ['C:\\Glimo\\Glimo.exe', '--glimo-hook'],
    });
    expect(entries.Stop[0].hooks[0]).toMatchObject({
      command: 'C:\\Glimo\\Glimo.exe',
      args: ['--glimo-hook', '/h/.glimo/hook.mjs'],
    });
    const twice = mergeHooks(mergeHooks({}, entries), hookEntries('/h/.glimo/hook.mjs'));
    expect(twice.hooks.Stop).toHaveLength(1);
    expect(twice.hooks.Stop[0].hooks[0].command).toBe('node');
  });
});
