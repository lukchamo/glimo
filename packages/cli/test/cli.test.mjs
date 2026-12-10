import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  buildStatus,
  claudeHookStatus,
  cleanAsk,
  lastQuestion,
  loadConfig,
  main,
  parseAction,
  parseArgs,
  safeQuestion,
  VERSION,
  withAsk,
  withClaudeHooks,
} from '../bin/glimo.mjs';

describe('arguments', () => {
  it('splits positionals and flags, repeated flags become lists', () => {
    expect(
      parseArgs([
        'status',
        'sales',
        'waiting',
        'Wants',
        'approval',
        '--name',
        'Sales',
        '--action',
        'a:A',
        '--action=b:B',
        '--no-open',
      ]),
    ).toEqual({
      positional: ['status', 'sales', 'waiting', 'Wants', 'approval'],
      flags: { name: 'Sales', action: ['a:A', 'b:B'], 'no-open': true },
    });
  });

  it('parses actions: first is primary, "sensitive" is a suffix, labels may contain colons', () => {
    expect(parseAction('approve:Approve sending:sensitive', 0)).toEqual({
      id: 'approve',
      label: 'Approve sending',
      kind: 'primary',
      sensitive: true,
    });
    expect(parseAction('open:See 12:30 slot', 1)).toEqual({
      id: 'open',
      label: 'See 12:30 slot',
      kind: 'secondary',
    });
    expect(parseAction('retry')).toMatchObject({ id: 'retry', label: 'retry' });
  });

  it('builds a status and refuses unknown states', () => {
    expect(
      buildStatus('sales', 'waiting', 'Wants to send 12 emails', {
        name: 'Sales',
        action: 'approve:Approve:sensitive',
      }),
    ).toEqual({
      agent: { id: 'sales', name: 'Sales' },
      state: 'waiting',
      say: 'Wants to send 12 emails',
      actions: [{ id: 'approve', label: 'Approve', kind: 'primary', sensitive: true }],
    });
    expect(() => buildStatus('sales', 'dancing')).toThrow(/not a state/);
  });
});

describe('against a server', () => {
  const requests = [];
  let server;
  let url;
  const cwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'glimo-cli-'));

  beforeAll(async () => {
    server = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk) => {
        body += chunk;
      });
      request.on('end', () => {
        requests.push({
          method: request.method,
          url: request.url,
          auth: request.headers.authorization,
          body: body ? JSON.parse(body) : null,
        });
        response.setHeader('content-type', 'application/json');
        if (request.url === '/api/vitrinas') {
          response.statusCode = 201;
          response.end(
            JSON.stringify({
              id: 'vtest',
              key: 'gk_test',
              url: `${url}/v/vtest`,
              mcp: `${url}/mcp/vtest`,
            }),
          );
        } else if (request.url.includes('/actions')) {
          response.end(
            JSON.stringify({
              actions: [{ id: '1', agentId: 'sales', actionId: 'approve', at: 'now' }],
            }),
          );
        } else if (request.url.endsWith('/status') && body.includes('"bad"')) {
          response.statusCode = 422;
          response.end(
            JSON.stringify({
              error: {
                message: 'That is not a valid Glimo Spec status.',
                issues: [{ path: 'agent.id', message: 'Invalid' }],
              },
            }),
          );
        } else {
          response.end(JSON.stringify({ ok: true, seq: 1 }));
        }
      });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${server.address().port}`;
    process.chdir(dir);
  });

  afterAll(() => {
    process.chdir(cwd);
    server.close();
  });

  it('init creates a vitrina and saves it where git will not see it', async () => {
    const lines = [];
    await main(['init', '--url', url, '--no-open'], (line) => lines.push(line));
    expect(lines.join('\n')).toContain(`${url}/v/vtest#k=gk_test`);
    expect(JSON.parse(readFileSync(join(dir, '.glimo/config.json'), 'utf8'))).toEqual({
      url,
      id: 'vtest',
      key: 'gk_test',
    });
    expect(readFileSync(join(dir, '.glimo/.gitignore'), 'utf8')).toBe('*\n');
    expect(loadConfig({}, dir)).toMatchObject({ id: 'vtest' });
  });

  it('status sends the key as a header, never in the URL', async () => {
    const lines = [];
    await main(
      ['status', 'sales', 'waiting', 'Wants', 'approval', '--action', 'approve:Approve:sensitive'],
      (line) => lines.push(line),
    );
    const sent = requests.at(-1);
    expect(sent).toMatchObject({
      method: 'POST',
      url: '/api/vitrinas/vtest/status',
      auth: 'Bearer gk_test',
    });
    expect(sent.url).not.toContain('gk_');
    expect(sent.body).toMatchObject({
      state: 'waiting',
      say: 'Wants approval',
      actions: [{ id: 'approve', sensitive: true }],
    });
    expect(lines[0]).toBe('sales: waiting — Wants approval');
  });

  it('wait prints the decision and reports it through the exit code', async () => {
    const lines = [];
    const code = await main(['wait', 'sales', '--seconds', '1'], (line) => lines.push(line));
    expect(code).toBe(0);
    expect(JSON.parse(lines[0])).toMatchObject([{ actionId: 'approve' }]);
    expect(requests.at(-1).url).toBe('/api/vitrinas/vtest/actions?agent=sales&wait=1');
  });

  it('explains what the server rejected', async () => {
    await expect(main(['status', 'bad', 'idle'], () => {})).rejects.toThrow(/agent\.id: Invalid/);
  });

  it('prints help and version without a vitrina', async () => {
    const lines = [];
    await main(['--version'], (line) => lines.push(line));
    await main([], (line) => lines.push(line));
    expect(lines[0]).toBe(VERSION);
    expect(lines[1]).toContain('glimo init');
  });
});

describe('Claude Code hooks', () => {
  it('turns each moment into a status, with the tool kind and never the content', () => {
    const prompt = claudeHookStatus({
      hook_event_name: 'UserPromptSubmit',
      prompt: 'my secret plan',
    });
    expect(prompt).toEqual({
      agent: { id: 'claude-code', name: 'Claude Code' },
      state: 'thinking',
      say: 'Thinking about what you asked',
    });
    expect(JSON.stringify(prompt)).not.toContain('secret');

    const edit = claudeHookStatus({
      hook_event_name: 'PreToolUse',
      tool_name: 'Edit',
      tool_input: { file_path: '/home/me/secret.ts' },
    });
    expect(edit).toMatchObject({ state: 'working', tools: ['code-editor'] });
    expect(JSON.stringify(edit)).not.toContain('secret');

    expect(
      claudeHookStatus({ hook_event_name: 'PreToolUse', tool_name: 'WebSearch' }),
    ).toMatchObject({ state: 'working', tools: ['web-search'] });
    expect(
      claudeHookStatus({ hook_event_name: 'PreToolUse', tool_name: 'mcp__gmail__send_email' }),
    ).toMatchObject({ tools: ['gmail'] });
    expect(
      claudeHookStatus({ hook_event_name: 'PreToolUse', tool_name: 'AskUserQuestion' }),
    ).toMatchObject({ state: 'waiting' });
    expect(claudeHookStatus({ hook_event_name: 'Notification', message: 'x' })).toMatchObject({
      state: 'waiting',
    });
    expect(claudeHookStatus({ hook_event_name: 'Stop' })).toMatchObject({ state: 'done' });
    expect(claudeHookStatus({ hook_event_name: 'PostToolUse' })).toBeNull();
    expect(claudeHookStatus(null)).toBeNull();
  });

  it('shows running out of usage as an empty battery, and compacting as work', () => {
    const limit = claudeHookStatus(
      { hook_event_name: 'StopFailure', error: 'rate_limit', error_details: '429' },
      { locale: 'es' },
    );
    expect(limit).toMatchObject({ state: 'tired' });
    expect(limit.say).toContain('Vuelvo cuando se reinicie tu límite');
    expect(JSON.stringify(limit)).not.toContain('429');
    expect(
      claudeHookStatus({ hook_event_name: 'StopFailure', error: 'server_error' }),
    ).toMatchObject({ state: 'blocked' });
    const notify = (notification_type) =>
      claudeHookStatus({ hook_event_name: 'Notification', notification_type, message: 'x' });
    expect(notify('quota_auto_resume_disabled')).toMatchObject({ state: 'tired' });
    expect(notify('quota_auto_resume_fired')).toMatchObject({ state: 'working' });
    expect(notify('quota_auto_resume_stale')).toMatchObject({ state: 'waiting' });
    expect(claudeHookStatus({ hook_event_name: 'PreCompact' })).toMatchObject({ state: 'working' });
    const hooks = withClaudeHooks({}, 'glimo hook').hooks;
    expect(hooks.StopFailure).toHaveLength(1);
  });

  it('speaks Spanish and takes another agent id', () => {
    expect(
      claudeHookStatus({ hook_event_name: 'Stop' }, { agent: 'mi-claude', locale: 'es' }),
    ).toMatchObject({ agent: { id: 'mi-claude' }, say: 'Terminé, te toca' });
  });

  it('adds its hooks once, keeps the others, and takes only its own out', () => {
    const mine = { matcher: 'Bash', hooks: [{ type: 'command', command: 'echo hi' }] };
    const settings = { model: 'x', hooks: { PreToolUse: [mine] } };
    const once = withClaudeHooks(settings, 'node "/x/glimo.mjs" hook');
    const twice = withClaudeHooks(once, 'node "/x/glimo.mjs" hook');
    expect(twice).toEqual(once);
    expect(once.model).toBe('x');
    expect(once.hooks.PreToolUse).toHaveLength(2);
    expect(once.hooks.PreToolUse[0]).toBe(mine);
    expect(once.hooks.Stop[0].hooks[0].command).toBe('node "/x/glimo.mjs" hook');

    const removed = withClaudeHooks(once, '', { remove: true });
    expect(removed).toEqual({ model: 'x', hooks: { PreToolUse: [mine] } });
    expect(withClaudeHooks({}, '', { remove: true })).toEqual({});
  });
});

describe('glimo ask', () => {
  const stop = { hook_event_name: 'Stop', session_id: 's' };

  it('the glim asks the question the AI left, in its own words', () => {
    const done = claudeHookStatus(stop, { locale: 'es' });
    expect(withAsk(done, stop, { say: '¿Hago el commit?' })).toMatchObject({
      state: 'waiting',
      say: '¿Hago el commit?',
    });
  });

  it('without a question, or on any other event, nothing changes', () => {
    const done = claudeHookStatus(stop, { locale: 'es' });
    expect(withAsk(done, stop, null)).toBe(done);
    const prompt = { hook_event_name: 'UserPromptSubmit' };
    const thinking = claudeHookStatus(prompt);
    expect(withAsk(thinking, prompt, { say: '¿Sigo?' })).toBe(thinking);
  });

  it('keeps the question to one short line', () => {
    expect(cleanAsk('  ¿Hago\n el   commit? ')).toBe('¿Hago el commit?');
    expect(cleanAsk('a'.repeat(300))).toHaveLength(120);
  });
});

describe('reading the closing question (--read-questions)', () => {
  const line = (entry) => JSON.stringify(entry);
  const said = (text) =>
    line({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
  const typed = (text) => line({ type: 'user', message: { content: text } });
  const tool = line({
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
    expect(lastQuestion([typed('hola'), boxed, tool, said('Hecho.')])).toBe('¿Lo subo?');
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
});
