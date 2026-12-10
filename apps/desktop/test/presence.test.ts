import { describe, expect, it } from 'vitest';
import { appName, frontApp, IDLE_AWAY_SECONDS, isAway, watchFront } from '../src/presence.js';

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

  it('watching your AI work without touching anything for a few minutes is being here', () => {
    expect(isAway('claude', 144, watch)).toBe(false);
    expect(isAway('claude', IDLE_AWAY_SECONDS - 1, watch)).toBe(false);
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

describe('watchFront', () => {
  it.runIf(process.platform === 'win32')(
    'keeps saying which program is in front until it is stopped',
    async () => {
      const names: string[] = [];
      const stop = watchFront((name) => names.push(name));
      await new Promise((resolve) => setTimeout(resolve, 4000));
      stop();
      const seen = names.length;
      await new Promise((resolve) => setTimeout(resolve, 1500));
      expect(seen).toBeGreaterThanOrEqual(1);
      expect(names.length).toBe(seen);
    },
    10_000,
  );

  it('does nothing where the system cannot say', () => {
    const stop = watchFront(() => {
      throw new Error('never');
    }, 'linux');
    stop();
  });
});
