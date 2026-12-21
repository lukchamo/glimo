import { mkdir, mkdtemp, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseUsageLine, readUsage } from '../src/usage.js';

const NOW = Date.parse('2026-12-16T06:00:00.000Z');
const line = (timestamp: string, fields: Record<string, unknown> = {}) =>
  JSON.stringify({
    timestamp,
    type: 'event_msg',
    payload: {
      type: 'token_count',
      info: { transcript: 'private conversation', prompt: 'secret' },
      rate_limits: {
        limit_id: 'codex',
        primary: { used_percent: 5, window_minutes: 43200, resets_at: NOW / 1000 + 60 },
        ...fields,
      },
    },
  });

async function folder() {
  const root = await mkdtemp(join(tmpdir(), 'glimo-usage-'));
  const day = join(root, '2026', '12', '16');
  await mkdir(day, { recursive: true });
  return { root, day };
}

describe('Codex usage reader', () => {
  it('reads a valid line and returns only the two allowed fields', async () => {
    const { root, day } = await folder();
    await writeFile(join(day, 'rollout-a.jsonl'), `${line('2026-12-16T05:56:37.834Z')}\n`);
    const result = await readUsage(root, NOW);
    expect(result).toEqual({ used: 5, resetsAt: NOW + 60_000 });
    expect(Object.keys(result ?? {}).sort()).toEqual(['resetsAt', 'used']);
    expect(JSON.stringify(result)).not.toContain('private');
  });

  it('keeps searching when rate_limits is null and chooses the higher valid window', () => {
    const noLimits = JSON.stringify({
      timestamp: '2026-12-16T05:00:00Z',
      type: 'event_msg',
      payload: { type: 'token_count', rate_limits: null },
    });
    expect(parseUsageLine(noLimits, NOW)).toBeNull();
    expect(
      parseUsageLine(
        line('2026-12-16T05:00:00Z', {
          primary: null,
          secondary: { used_percent: 32, resets_at: NOW / 1000 + 3600 },
        }),
        NOW,
      ),
    ).toMatchObject({ used: 32, resetsAt: NOW + 3_600_000 });
    expect(
      parseUsageLine(
        line('2026-12-16T05:00:00Z', {
          secondary: { used_percent: 81, resets_at: NOW / 1000 + 3600 },
        }),
        NOW,
      )?.used,
    ).toBe(81);
    expect(
      parseUsageLine(
        line('2026-12-16T05:00:00Z', {
          primary: { used_percent: 92, resets_at: NOW / 1000 - 1 },
          secondary: { used_percent: 31, resets_at: NOW / 1000 + 3600 },
        }),
        NOW,
      )?.used,
    ).toBe(31);
    expect(
      parseUsageLine(
        line('2026-12-16T05:00:00Z', {
          primary: { used_percent: 99, resets_at: NOW / 1000 - 1 },
          secondary: null,
        }),
        NOW,
      ),
    ).toBeNull();
  });

  it('keeps a valid reading further back when the newest line has null rate_limits', async () => {
    const { root, day } = await folder();
    const unavailable = JSON.stringify({
      timestamp: '2026-12-16T05:30:00Z',
      type: 'event_msg',
      payload: { type: 'token_count', rate_limits: null },
    });
    await writeFile(
      join(day, 'rollout-a.jsonl'),
      `${line('2026-12-16T05:00:00Z')}\n${unavailable}\n`,
    );
    expect(await readUsage(root, NOW)).toEqual({ used: 5, resetsAt: NOW + 60_000 });
  });

  it('ignores other limit ids, broken JSON, and unexpected structures', () => {
    expect(parseUsageLine(line('2026-12-16T05:00:00Z', { limit_id: 'model' }), NOW)).toBeNull();
    expect(parseUsageLine('{broken', NOW)).toBeNull();
    expect(
      parseUsageLine(
        JSON.stringify({
          type: 'event_msg',
          payload: { type: 'token_count', rate_limits: { primary: {} } },
        }),
        NOW,
      ),
    ).toBeNull();
  });

  it('skips a line cut at the beginning of the tail and reads the valid line after it', async () => {
    const { root, day } = await folder();
    const cut = `${'x'.repeat(300 * 1024)}\n`;
    await writeFile(join(day, 'rollout-a.jsonl'), `${cut}${line('2026-12-16T05:00:00Z')}\n`);
    expect(await readUsage(root, NOW)).toEqual({ used: 5, resetsAt: NOW + 60_000 });
  });

  it('chooses the latest timestamp across files, not the newest modified file', async () => {
    const { root, day } = await folder();
    const olderEvent = join(day, 'rollout-new-file.jsonl');
    const newerEvent = join(day, 'rollout-old-file.jsonl');
    await writeFile(
      olderEvent,
      `${line('2026-12-16T04:00:00Z', { primary: { used_percent: 11, resets_at: NOW / 1000 + 600 } })}\n`,
    );
    await writeFile(
      newerEvent,
      `${line('2026-12-16T05:00:00Z', { primary: { used_percent: 22, resets_at: NOW / 1000 + 600 } })}\n`,
    );
    await utimes(olderEvent, new Date(NOW), new Date(NOW));
    await utimes(newerEvent, new Date(NOW - 60_000), new Date(NOW - 60_000));
    expect(await readUsage(root, NOW)).toEqual({ used: 22, resetsAt: NOW + 600_000 });
  });

  it('does not inspect more than the 20 most recently modified files', async () => {
    const { root, day } = await folder();
    for (let index = 0; index < 21; index++) {
      const path = join(day, `rollout-${String(index).padStart(2, '0')}.jsonl`);
      await writeFile(path, index === 0 ? `${line('2026-12-16T05:00:00Z')}\n` : 'no reading\n');
      const modified = new Date(NOW - (21 - index) * 1000);
      await utimes(path, modified, modified);
    }
    expect(await readUsage(root, NOW)).toBeNull();
  });

  it('returns null when the sessions folder is missing', async () => {
    expect(await readUsage(join(tmpdir(), 'glimo-usage-not-present'), NOW)).toBeNull();
  });
});
