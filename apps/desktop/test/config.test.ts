import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  beside,
  DEFAULT_SETTINGS,
  floatUrl,
  frameFor,
  keepInside,
  onScreen,
  parseSettings,
  pickCharacter,
  projectVitrina,
  readVitrina,
  roomOf,
  windowSize,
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
    expect(floatUrl({ url: 'http://localhost:8787', id: ID }, 'star', 'codex')).toBe(
      `http://localhost:8787/v/${ID}?float=&avatar=star&ai=codex`,
    );
  });
});

describe('parseSettings', () => {
  it('keeps what is valid and drops the rest', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('not json')).toEqual(DEFAULT_SETTINGS);
    expect(
      parseSettings(JSON.stringify({ avatar: 'star', onTop: false, position: { x: 10, y: 20 } })),
    ).toMatchObject({
      onTop: false,
      characters: { claude: { avatar: 'star', position: { x: 10, y: 20 }, shown: true } },
    });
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

describe('a character for each AI', () => {
  it('keeps the one character of older versions for Claude Code, and gives Codex another', () => {
    for (const avatar of ['person', 'star', 'glim']) {
      const { claude, codex } = parseSettings(JSON.stringify({ avatar })).characters;
      expect(claude.avatar).toBe(avatar);
      expect(codex.avatar).not.toBe(avatar);
    }
  });

  it('remembers each one on its own', () => {
    const settings = parseSettings(null);
    settings.characters.codex = { avatar: 'buddy', position: { x: 5, y: 6 }, shown: false };
    expect(parseSettings(JSON.stringify(settings))).toEqual(settings);
    expect(DEFAULT_SETTINGS.characters.codex.shown).toBe(true);
  });

  it('never gives two AIs the same character: they trade', () => {
    const { characters } = parseSettings(null);
    const next = pickCharacter(characters, 'codex', 'person');
    expect([next.claude.avatar, next.codex.avatar]).toEqual(['star', 'person']);
    expect(pickCharacter(characters, 'codex', 'buddy').claude.avatar).toBe('person');
    expect(characters.codex.avatar).toBe('star');
  });

  it('shows one for each connected AI, less the ones taken off the screen', () => {
    const { characters } = parseSettings(null);
    expect(onScreen(characters, { claude: true, codex: true })).toEqual(['claude', 'codex']);
    expect(onScreen(characters, { claude: false, codex: true })).toEqual(['codex']);
    expect(onScreen(characters, { claude: false, codex: false })).toEqual(['claude']);
    expect(onScreen(characters, null)).toEqual(['claude']);
    // Every AI disconnected by the person: no character stays, not even Claude's asleep.
    expect(onScreen(characters, { claude: false, codex: false }, true)).toEqual([]);
    expect(onScreen(characters, { claude: false, codex: true }, true)).toEqual(['codex']);
    expect(onScreen(characters, null, true)).toEqual(['claude']);
    characters.claude.shown = false;
    expect(onScreen(characters, { claude: true, codex: true })).toEqual(['codex']);
  });

  it('puts the second one next to the first, on the side with room', () => {
    const area = { x: 0, y: 0, width: 1920, height: 1040 };
    const size = { width: 220, height: 280 };
    expect(beside({ x: 1676, y: 736 }, size, area)).toEqual({ x: 1432, y: 736 });
    expect(beside({ x: 100, y: 736 }, size, area)).toEqual({ x: 344, y: 736 });
  });
});

describe('size and screen edges', () => {
  it('keeps only the sizes on offer', () => {
    expect(parseSettings(JSON.stringify({ scale: 1.5 })).scale).toBe(1.5);
    expect(parseSettings(JSON.stringify({ scale: 9 })).scale).toBe(1);
    expect(windowSize(1)).toEqual({ width: 220, height: 280 });
    expect(windowSize(0.75)).toEqual({ width: 165, height: 210 });
  });

  it('gives the character room to swing all round, the same at every size', () => {
    expect(frameFor(1, { x: 500, y: 300 })).toEqual({ x: 330, y: 240, width: 560, height: 560 });
    const at = { x: 500, y: 300 };
    for (const scale of [0.75, 1, 1.25, 1.5] as const) {
      const frame = frameFor(scale, at);
      const room = roomOf(scale);
      expect({ x: frame.x + room.left, y: frame.y + room.top }).toEqual(at);
    }
  });

  it('never lets the window leave the screen, on any side', () => {
    const area = { x: 0, y: 0, width: 1920, height: 1040 };
    const size = { width: 220, height: 280 };
    expect(keepInside({ x: 500, y: 300 }, size, area)).toEqual({ x: 500, y: 300 });
    expect(keepInside({ x: 1900, y: 1000 }, size, area)).toEqual({ x: 1700, y: 760 });
    expect(keepInside({ x: -80, y: -30 }, size, area)).toEqual({ x: 0, y: 0 });
    // A second screen to the left of the main one.
    const left = { x: -1280, y: 0, width: 1280, height: 984 };
    expect(keepInside({ x: -1300, y: 900 }, size, left)).toEqual({ x: -1280, y: 704 });
  });
});

describe('projectVitrina', () => {
  const env = { GLIMO_URL: 'http://localhost:8787', GLIMO_VITRINA: 'v0123456789abcdefghjkmnpq' };

  it('uses the project while developing Glimo', () => {
    expect(projectVitrina(false, env, process.cwd())?.id).toBe(env.GLIMO_VITRINA);
  });

  it('never, once installed, even when opened from inside a project', () => {
    expect(projectVitrina(true, env, process.cwd())).toBeNull();
  });
});
