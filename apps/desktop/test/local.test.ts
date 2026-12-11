import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  acceptKey,
  cleanStatus,
  frame,
  newLocal,
  parseLocal,
  readFrames,
  startLocal,
} from '../src/local.js';

describe('cleanStatus', () => {
  const now = new Date('2026-12-09T10:00:00.000Z');

  it('keeps a hook status as the hosted vitrina would', () => {
    expect(
      cleanStatus(
        {
          agent: { id: 'claude-code', name: 'Claude Code' },
          state: 'working',
          say: 'Editando',
          tools: ['code-editor'],
          updatedAt: 'whatever the sender says',
        },
        now,
      ),
    ).toEqual({
      spec: 'glimo/0.1',
      agent: { id: 'claude-code', name: 'Claude Code' },
      state: 'working',
      say: 'Editando',
      tools: ['code-editor'],
      updatedAt: now.toISOString(),
    });
  });

  it('never keeps what the agent sees or thinks', () => {
    const status = cleanStatus({
      agent: { id: 'a' },
      state: 'idle',
      pov: { app: 'mail', items: [{ title: 'secret' }] },
      thoughts: [{ at: 'x', text: 'secret' }],
    });
    expect(JSON.stringify(status)).not.toContain('secret');
  });

  it('refuses what is not a status, and keeps sizes sane', () => {
    for (const raw of [
      null,
      [],
      'x',
      { state: 'idle' },
      { agent: { id: 'a' }, state: 'dancing' },
    ]) {
      expect(cleanStatus(raw)).toBeNull();
    }
    expect(cleanStatus({ agent: { id: '../x' }, state: 'idle' })).toBeNull();
    expect(
      cleanStatus({ agent: { id: 'a' }, state: 'idle', say: 'a'.repeat(999) })?.say,
    ).toHaveLength(280);
  });
});

describe('the live channel', () => {
  it('answers the handshake like RFC 6455 says', () => {
    expect(acceptKey('dGhlIHNhbXBsZSBub25jZQ==')).toBe('s3pPLMBiTxaQ9kYGzzhZRbK+xOo=');
  });

  it('reads what it writes, short and long', () => {
    for (const size of [5, 300, 70_000]) {
      const text = 'x'.repeat(size);
      const masked = mask(frame(text));
      const { frames, rest } = readFrames(Buffer.concat([masked, masked.subarray(0, 1)]));
      expect(frames).toHaveLength(1);
      expect(frames[0]?.payload.toString()).toBe(text);
      expect(rest).toHaveLength(1);
    }
  });
});

/** A browser masks what it sends: turn a server frame into a client one. */
function mask(serverFrame: Buffer): Buffer {
  const second = serverFrame[1] as number;
  const headLength = (second & 0x7f) === 126 ? 4 : (second & 0x7f) === 127 ? 10 : 2;
  const key = Buffer.from([1, 2, 3, 4]);
  const payload = Buffer.from(serverFrame.subarray(headLength));
  for (let i = 0; i < payload.length; i++)
    payload[i] = (payload[i] as number) ^ (key[i % 4] as number);
  const head = Buffer.from(serverFrame.subarray(0, headLength));
  head[1] = (head[1] as number) | 0x80;
  return Buffer.concat([head, key, payload]);
}

describe('local identity', () => {
  it('makes ids like the hosted ones, and reads only valid files', () => {
    const local = newLocal(47821);
    expect(local.id).toMatch(/^v[0-9a-hjkmnp-tv-z]{24}$/);
    expect(local.key).toMatch(/^gk_[0-9a-f]{48}$/);
    expect(parseLocal(JSON.stringify(local))).toEqual(local);
    expect(parseLocal('{}')).toBeNull();
    expect(parseLocal('nope')).toBeNull();
  });
});

describe('the vitrina inside the app', () => {
  const local = newLocal(40000 + Math.floor(Math.random() * 20000));
  const site = mkdtempSync(join(tmpdir(), 'glimo-site-'));
  let server: Server;
  let url: string;

  beforeAll(async () => {
    mkdirSync(join(site, 'v'));
    writeFileSync(join(site, 'v', 'index.html'), '<p>float</p>');
    writeFileSync(join(site, 'secret.txt'), 'no');
    const started = await startLocal(local, join(site, 'v', '..'));
    server = started.server;
    url = `http://127.0.0.1:${started.port}`;
  });
  afterAll(() => server.close());

  const post = (body: unknown, key = local.key) =>
    fetch(`${url}/api/vitrinas/${local.id}/status`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('takes a status with the key, and only with it', async () => {
    expect((await post({ agent: { id: 'claude-code' }, state: 'idle' }, 'gk_wrong')).status).toBe(
      401,
    );
    const sent = await post({
      agent: { id: 'claude-code', name: 'Claude Code' },
      state: 'thinking',
    });
    expect(await sent.json()).toEqual({ ok: true, seq: 1 });
    const snapshot = (await (await fetch(`${url}/api/vitrinas/${local.id}`)).json()) as {
      agents: { state: string }[];
    };
    expect(snapshot.agents.map((agent) => agent.state)).toEqual(['thinking']);
  });

  it('streams a snapshot, then each change, to the page', async () => {
    const socket = new WebSocket(
      `ws://127.0.0.1:${new URL(url).port}/api/vitrinas/${local.id}/live`,
    );
    const events: { t: string; agent?: { state: string } }[] = [];
    socket.onmessage = (message) => {
      if (message.data !== 'pong') events.push(JSON.parse(String(message.data)));
    };
    await new Promise((resolve) => {
      socket.onopen = resolve;
    });
    await post({ agent: { id: 'claude-code' }, state: 'done', say: 'Terminé, te toca' });
    await new Promise((resolve) => setTimeout(resolve, 150));
    socket.close();
    expect(events.map((event) => event.t)).toEqual(['snapshot', 'upsert']);
    expect(events[1]?.agent?.state).toBe('done');
  });

  it('serves the character page for any /v/ address, and nothing outside the site', async () => {
    expect(await (await fetch(`${url}/v/${local.id}?float`)).text()).toBe('<p>float</p>');
    expect((await fetch(`${url}/..%2f..%2fetc`)).status).toBe(404);
  });

  it('lets a glim leave when its session ends, with the key only', async () => {
    await post({ agent: { id: 'cc-shop-ab12', name: 'Claude · shop' }, state: 'done' });
    const leave = (key = local.key) =>
      fetch(`${url}/api/vitrinas/${local.id}/agents/cc-shop-ab12`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${key}` },
      });
    expect((await leave('gk_wrong')).status).toBe(401);
    expect((await leave()).status).toBe(200);
    expect((await leave()).status).toBe(404);
    const snapshot = (await (await fetch(`${url}/api/vitrinas/${local.id}`)).json()) as {
      agents: { agent: { id: string } }[];
    };
    expect(snapshot.agents.map((agent) => agent.agent.id)).not.toContain('cc-shop-ab12');
  });

  it('does not answer other websites', async () => {
    const response = await fetch(`${url}/api/vitrinas/${local.id}`, {
      headers: { origin: 'https://evil.example' },
    });
    expect(response.status).toBe(403);
  });
});
