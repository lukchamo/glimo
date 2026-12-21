import { describe, expect, it } from 'vitest';
import { CODEX_OPEN_ID, namesCodex, standIn } from '../src/codex-open.js';

describe('a Codex that is open but has said nothing', () => {
  it('is found by its program only', () => {
    expect(namesCodex('"codex.exe","27544","Console","1","132.976 KB"')).toBe(true);
    expect(namesCodex('launchd\ncodex\nFinder')).toBe(true);
    expect(namesCodex('INFO: No tasks are running which match the specified criteria.')).toBe(
      false,
    );
    expect(namesCodex('"codex-windows-sandbox-service.exe","7424"')).toBe(false);
  });

  it('shows as ready until a real session takes over or it closes', () => {
    expect(standIn(true, ['cc-glimo-1234'])).toBe('show');
    expect(standIn(true, [CODEX_OPEN_ID])).toBeNull();
    expect(standIn(true, [CODEX_OPEN_ID, 'cx-glimo-1234'])).toBe('hide');
    expect(standIn(true, ['cx-glimo-1234'])).toBeNull();
    expect(standIn(false, [CODEX_OPEN_ID])).toBe('hide');
    expect(standIn(false, [])).toBeNull();
  });
});
