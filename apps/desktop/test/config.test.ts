import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  floatUrl,
  parseSettings,
  parseVitrinaLink,
  readVitrina,
} from '../src/config.js';

const ID = 'vabcdefghjkmnpqrstvwxyz01';

function project(config: unknown): string {
  const root = mkdtempSync(join(tmpdir(), 'glimo-desktop-'));
  mkdirSync(join(root, '.glimo'));
  writeFileSync(join(root, '.glimo', 'config.json'), JSON.stringify(config));
  const inner = join(root, 'apps', 'desktop');
  mkdirSync(inner, { recursive: true });
  return inner;
}

describe('readVitrina', () => {
  it('finds the CLI config walking up, and keeps only the address', () => {
    const cwd = project({ url: 'http://localhost:8787/', id: ID, key: 'gk_secret' });
    const vitrina = readVitrina({}, cwd);
    expect(vitrina).toEqual({ url: 'http://localhost:8787', id: ID });
    expect(JSON.stringify(vitrina)).not.toContain('gk_');
  });

  it('lets the environment choose', () => {
    const cwd = project({ url: 'http://localhost:8787', id: ID });
    const other = `v${'0'.repeat(24)}`;
    expect(readVitrina({ GLIMO_URL: 'https://glimo.dev', GLIMO_VITRINA: other }, cwd)).toEqual({
      url: 'https://glimo.dev',
      id: other,
    });
  });

  it('says nothing when there is no vitrina or it looks wrong', () => {
    expect(readVitrina({}, mkdtempSync(join(tmpdir(), 'glimo-none-')))).toBeNull();
    expect(readVitrina({}, project({ id: '../../etc' }))).toBeNull();
    expect(readVitrina({}, project({ url: 'file:///c:/', id: ID }))).toBeNull();
  });
});

describe('floatUrl', () => {
  it('opens the float view of the vitrina with the chosen character', () => {
    expect(floatUrl({ url: 'http://localhost:8787', id: ID }, 'star')).toBe(
      `http://localhost:8787/v/${ID}?float=&avatar=star`,
    );
  });
});

describe('parseSettings', () => {
  it('keeps what is valid and drops the rest', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('not json')).toEqual(DEFAULT_SETTINGS);
    expect(
      parseSettings(JSON.stringify({ avatar: 'star', onTop: false, position: { x: 10, y: 20 } })),
    ).toEqual({ ...DEFAULT_SETTINGS, avatar: 'star', onTop: false, position: { x: 10, y: 20 } });
    expect(parseSettings(JSON.stringify({ watch: ['Code', 'claude'] })).watch).toEqual([
      'Code',
      'claude',
    ]);
    expect(parseSettings(JSON.stringify({ watch: [] })).watch).toEqual(['claude']);
    expect(parseSettings(JSON.stringify({ watch: [3] })).watch).toEqual(['claude']);
    expect(parseSettings(JSON.stringify({ avatar: 'dragon', position: { x: 'a' } }))).toEqual(
      DEFAULT_SETTINGS,
    );
  });
});

describe('parseVitrinaLink', () => {
  it('keeps the address and the id, never the key', () => {
    const vitrina = parseVitrinaLink(`  http://localhost:8787/v/${ID}#k=gk_secret `);
    expect(vitrina).toEqual({ url: 'http://localhost:8787', id: ID });
    expect(JSON.stringify(vitrina)).not.toContain('gk_');
    expect(parseVitrinaLink(`https://glimo.dev/v/${ID}/?float`)).toEqual({
      url: 'https://glimo.dev',
      id: ID,
    });
  });

  it('refuses anything that is not a vitrina link', () => {
    for (const text of [
      '',
      'hola',
      `file:///v/${ID}`,
      'https://glimo.dev/v/../../etc',
      `https://glimo.dev/x/${ID}`,
    ]) {
      expect(parseVitrinaLink(text)).toBeNull();
    }
  });

  it('is remembered in the settings, and only if it is valid', () => {
    const saved = { vitrina: { url: 'http://localhost:8787', id: ID } };
    expect(parseSettings(JSON.stringify(saved)).vitrina).toEqual(saved.vitrina);
    expect(parseSettings(JSON.stringify({ vitrina: { url: 'x', id: '1' } })).vitrina).toBeNull();
  });
});
