import { describe, expect, it } from 'vitest';
import { appName, frontApp, IDLE_AWAY_SECONDS, isAway } from '../src/presence.js';

const watch = ['claude'];

describe('isAway', () => {
  it('you are here while the AI is in front and you are using the computer', () => {
    expect(isAway('claude', 0, watch)).toBe(false);
    expect(isAway('Claude.exe', 10, watch)).toBe(false);
  });

  it('you are away when another app is in front', () => {
    expect(isAway('brave', 0, watch)).toBe(true);
    expect(isAway('Spotify', 3, watch)).toBe(true);
  });

  it('you are away when nobody has touched the computer for a while, even with the AI in front', () => {
    expect(isAway('claude', IDLE_AWAY_SECONDS, watch)).toBe(true);
  });

  it('when the app in front cannot be known, only the idle time counts', () => {
    expect(isAway(null, 0, watch)).toBe(false);
    expect(isAway(null, IDLE_AWAY_SECONDS + 1, watch)).toBe(true);
    expect(isAway('  ', 0, watch)).toBe(false);
  });

  it('the settings can name more apps', () => {
    expect(isAway('Code', 0, ['claude', 'Code.exe'])).toBe(false);
  });
});

describe('appName', () => {
  it('ignores case, spaces and the file extension', () => {
    expect(appName(' Claude.EXE ')).toBe('claude');
    expect(appName('Claude.app')).toBe('claude');
  });
});

describe('frontApp', () => {
  it('says it does not know on systems it cannot ask', async () => {
    await expect(frontApp('linux')).resolves.toBeNull();
  });
});
