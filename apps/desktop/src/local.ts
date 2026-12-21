// A vitrina inside the app, for this computer only. Claude Code's hooks (the same glimo CLI
// as always) send their statuses here instead of to a website, and the character's page is
// served from here too, so installing the app is all it takes: no link, no account, no
// internet. It speaks the same small API as the hosted vitrina (snapshot, status, live
// channel), so the page and the CLI work unchanged. It only listens on 127.0.0.1.

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import type { Duplex } from 'node:stream';

// ---------- the statuses it keeps ----------

const STATES = [
  'idle',
  'thinking',
  'working',
  'waiting',
  'blocked',
  'done',
  'tired',
  'sleeping',
] as const;
const URGENCIES = ['high', 'mid', 'low'] as const;
const MAX_AGENTS = 50;
const MAX_BODY = 32 * 1024;

export interface LocalStatus {
  spec: 'glimo/0.1';
  agent: { id: string; name: string };
  state: (typeof STATES)[number];
  updatedAt: string;
  [field: string]: unknown;
}

const text = (value: unknown, max: number): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined;

const words = (value: unknown, max = 20): string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const list = value.map((item) => text(item, 64)).filter((item): item is string => !!item);
  return list.length > 0 ? list.slice(0, max) : undefined;
};

const pick = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined =>
  allowed.find((item) => item === value);

/**
 * A Glimo Spec status from what a hook sent, keeping only the known fields with sane sizes.
 * What an agent sees and thinks (pov, thoughts) is sensitive and is never kept. Null when it
 * is not a status. The time is the app's, like on the hosted vitrina.
 */
export function cleanStatus(raw: unknown, now: Date = new Date()): LocalStatus | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const input = raw as Record<string, unknown>;
  const agent = input.agent as Record<string, unknown> | undefined;
  const id = typeof agent?.id === 'string' && /^[\w.-]{1,64}$/.test(agent.id) ? agent.id : null;
  const state = pick(input.state, STATES);
  if (!id || !state) return null;
  const status: LocalStatus = {
    spec: 'glimo/0.1',
    agent: { id, name: text(agent?.name, 80) ?? id },
    state,
    updatedAt: now.toISOString(),
  };
  const say = text(input.say, 280);
  const reason = text(input.reason, 280);
  const urgency = pick(input.urgency, URGENCIES);
  const tools = words(input.tools);
  const skills = words(input.skills);
  const talkingTo = words(input.talkingTo);
  if (say) status.say = say;
  if (reason) status.reason = reason;
  if (urgency) status.urgency = urgency;
  if (tools) status.tools = tools;
  if (skills) status.skills = skills;
  if (talkingTo) status.talkingTo = talkingTo;
  if (Array.isArray(input.actions)) {
    const actions = input.actions
      .map((action: Record<string, unknown> | null) => {
        const actionId = text(action?.id, 64);
        if (!actionId) return null;
        return {
          id: actionId,
          label: text(action?.label, 80) ?? actionId,
          ...(pick(action?.kind, ['primary', 'secondary'] as const) ? { kind: action?.kind } : {}),
          ...(action?.sensitive === true ? { sensitive: true } : {}),
        };
      })
      .filter(Boolean)
      .slice(0, 6);
    if (actions.length > 0) status.actions = actions;
  }
  if (input.world && typeof input.world === 'object') {
    const world = input.world as Record<string, unknown>;
    const kept = {
      ...(text(world.id, 64) ? { id: text(world.id, 64) } : {}),
      ...(text(world.spot, 64) ? { spot: text(world.spot, 64) } : {}),
      ...(text(world.activity, 64) ? { activity: text(world.activity, 64) } : {}),
    };
    if (Object.keys(kept).length > 0) status.world = kept;
  }
  return status;
}

// ---------- the live channel: the smallest WebSocket that does the job ----------

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

/** The answer to a WebSocket handshake key (RFC 6455). */
export const acceptKey = (key: string): string =>
  createHash('sha1')
    .update(key + WS_GUID)
    .digest('base64');

/** One server-to-browser frame: final, unmasked. */
export function frame(payload: string | Buffer, opcode = 0x1): Buffer {
  const body = typeof payload === 'string' ? Buffer.from(payload) : payload;
  const length = body.length;
  const head =
    length < 126
      ? Buffer.from([0x80 | opcode, length])
      : length < 65536
        ? Buffer.from([0x80 | opcode, 126, length >> 8, length & 0xff])
        : Buffer.concat([Buffer.from([0x80 | opcode, 127]), bigLength(length)]);
  return Buffer.concat([head, body]);
}

function bigLength(length: number): Buffer {
  const out = Buffer.alloc(8);
  out.writeBigUInt64BE(BigInt(length));
  return out;
}

/** Frames from the browser (always masked). Returns the complete ones and what is left. */
export function readFrames(buffer: Buffer): {
  frames: { opcode: number; payload: Buffer }[];
  rest: Buffer;
} {
  const frames: { opcode: number; payload: Buffer }[] = [];
  let at = 0;
  while (buffer.length - at >= 2) {
    const opcode = (buffer[at] as number) & 0x0f;
    const masked = ((buffer[at + 1] as number) & 0x80) !== 0;
    let length = (buffer[at + 1] as number) & 0x7f;
    let offset = at + 2;
    if (length === 126) {
      if (buffer.length < offset + 2) break;
      length = buffer.readUInt16BE(offset);
      offset += 2;
    } else if (length === 127) {
      if (buffer.length < offset + 8) break;
      length = Number(buffer.readBigUInt64BE(offset));
      offset += 8;
    }
    const maskAt = offset;
    if (masked) offset += 4;
    if (buffer.length < offset + length) break;
    const payload = Buffer.from(buffer.subarray(offset, offset + length));
    if (masked) {
      for (let i = 0; i < payload.length; i++) {
        payload[i] = (payload[i] as number) ^ (buffer[maskAt + (i % 4)] as number);
      }
    }
    frames.push({ opcode, payload });
    at = offset + length;
  }
  return { frames, rest: buffer.subarray(at) };
}

// ---------- the server ----------

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.riv': 'application/octet-stream',
};

export interface Local {
  port: number;
  id: string;
  key: string;
}

/** A new identity for this computer's vitrina: an id like the hosted ones, and a key. */
export function newLocal(port: number): Local {
  const alphabet = '0123456789abcdefghjkmnpqrstvwxyz';
  const bytes = randomBytes(24);
  const id = `v${Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('')}`;
  return { port, id, key: `gk_${randomBytes(24).toString('hex')}` };
}

/** What a saved local.json holds, if it is one. */
export function parseLocal(textValue: string | null): Local | null {
  if (!textValue) return null;
  try {
    const raw = JSON.parse(textValue) as Partial<Local>;
    return Number.isInteger(raw.port) &&
      typeof raw.id === 'string' &&
      /^v[0-9a-hjkmnp-tv-z]{24}$/.test(raw.id) &&
      typeof raw.key === 'string' &&
      raw.key.startsWith('gk_')
      ? { port: raw.port as number, id: raw.id, key: raw.key }
      : null;
  } catch {
    return null;
  }
}

const sameKey = (given: string, key: string): boolean => {
  const a = Buffer.from(given);
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
};

/**
 * Starts this computer's vitrina on 127.0.0.1, on `local.port` or the next free one of ten.
 * Resolves with the port it got. `webRoot` is the built site (apps/web/dist).
 */
export function startLocal(
  local: Local,
  webRoot: string,
): Promise<{ port: number; server: Server }> {
  const agents = new Map<string, LocalStatus>();
  let seq = 0;
  const sockets = new Set<Duplex>();
  let origin = '';
  const base = `/api/vitrinas/${local.id}`;

  const json = (response: ServerResponse, status: number, body: unknown) => {
    response.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    });
    response.end(JSON.stringify(body));
  };

  const broadcast = (event: unknown) => {
    const data = frame(JSON.stringify(event));
    for (const socket of sockets) socket.write(data);
  };

  const readBody = (request: IncomingMessage): Promise<string | null> =>
    new Promise((resolve) => {
      let size = 0;
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_BODY) {
          resolve(null);
          request.destroy();
        } else chunks.push(chunk);
      });
      request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      request.on('error', () => resolve(null));
    });

  const serveFile = async (pathname: string, response: ServerResponse) => {
    const wanted = pathname === '/v' || pathname.startsWith('/v/') ? '/v/index.html' : pathname;
    let file = normalize(join(webRoot, decodeURIComponent(wanted)));
    if (!file.startsWith(normalize(webRoot) + sep) && file !== normalize(webRoot)) {
      return json(response, 404, { error: { message: 'Not found.' } });
    }
    try {
      if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
      const body = await readFile(file);
      response.writeHead(200, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        'cache-control': file.includes(`${sep}assets${sep}`)
          ? 'public, max-age=31536000, immutable'
          : 'no-cache',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
      });
      response.end(body);
    } catch {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      response.end('Not found.');
    }
  };

  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    // Another website open in a browser must not talk to this vitrina.
    const from = request.headers.origin;
    if (from && from !== origin) return json(response, 403, { error: { message: 'Forbidden.' } });

    if (url.pathname === base && request.method === 'GET') {
      return json(response, 200, { id: local.id, seq, agents: [...agents.values()] });
    }
    const allowed = () =>
      sameKey((request.headers.authorization ?? '').replace(/^Bearer /, ''), local.key);
    if (url.pathname === `${base}/status` && request.method === 'POST') {
      if (!allowed()) return json(response, 401, { error: { message: 'Wrong key.' } });
      const raw = await readBody(request);
      let parsed: unknown = null;
      try {
        parsed = raw ? JSON.parse(raw) : null;
      } catch {
        // falls through as not a status
      }
      const status = cleanStatus(parsed);
      if (!status) return json(response, 422, { error: { message: 'Not a Glimo Spec status.' } });
      if (!agents.has(status.agent.id) && agents.size >= MAX_AGENTS) {
        return json(response, 429, { error: { message: 'Too many agents.' } });
      }
      agents.set(status.agent.id, status);
      seq += 1;
      broadcast({ t: 'upsert', seq, agent: status });
      return json(response, 200, { ok: true, seq });
    }
    // A Claude Code session ended: its glim leaves, as on the hosted vitrina.
    const leaving = url.pathname.startsWith(`${base}/agents/`) && request.method === 'DELETE';
    if (leaving) {
      if (!allowed()) return json(response, 401, { error: { message: 'Wrong key.' } });
      const id = decodeURIComponent(url.pathname.slice(`${base}/agents/`.length));
      if (!agents.delete(id)) return json(response, 404, { error: { message: 'Unknown agent.' } });
      seq += 1;
      broadcast({ t: 'remove', seq, id });
      return json(response, 200, { ok: true, seq });
    }
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/mcp/')) {
      return json(response, 404, { error: { message: 'Not here.' } });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return json(response, 405, { error: { message: 'Method not allowed.' } });
    }
    return serveFile(url.pathname, response);
  });

  // The live channel: a snapshot first, then one message per change. Read-only: the page
  // may only say "ping".
  server.on('upgrade', (request: IncomingMessage, socket: Duplex) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    const key = request.headers['sec-websocket-key'];
    const from = request.headers.origin;
    if (url.pathname !== `${base}/live` || typeof key !== 'string' || (from && from !== origin)) {
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }
    socket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${acceptKey(key)}`,
        '',
        '',
      ].join('\r\n'),
    );
    sockets.add(socket);
    socket.write(frame(JSON.stringify({ t: 'snapshot', seq, agents: [...agents.values()] })));
    let pending: Buffer = Buffer.alloc(0);
    socket.on('data', (chunk: Buffer) => {
      const { frames, rest } = readFrames(Buffer.concat([pending, chunk]));
      pending = rest;
      for (const { opcode, payload } of frames) {
        if (opcode === 0x1 && payload.toString() === 'ping') socket.write(frame('pong'));
        else if (opcode === 0x9) socket.write(frame(payload, 0xa));
        else if (opcode === 0x8 || opcode === 0x1 || opcode === 0x2) {
          socket.end(frame(Buffer.from([0x03, 0xe8]), 0x8));
        }
      }
      if (pending.length > MAX_BODY) socket.destroy();
    });
    const drop = () => sockets.delete(socket);
    socket.on('close', drop);
    socket.on('error', drop);
  });

  return new Promise((resolve, reject) => {
    let port = local.port;
    const tryPort = () => {
      server.once('error', (error: NodeJS.ErrnoException) => {
        if (error.code === 'EADDRINUSE' && port < local.port + 9) {
          port += 1;
          tryPort();
        } else reject(error);
      });
      server.listen(port, '127.0.0.1', () => {
        origin = `http://127.0.0.1:${port}`;
        resolve({ port, server });
      });
    };
    tryPort();
  });
}
