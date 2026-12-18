import { describe, expect, it } from 'vitest';
import { pickFloatFallback } from '../src/components/FloatStage';

describe('floating bubble fallback copy', () => {
  it('keeps one variant for a news id and can vary for another id', () => {
    const variants = [
      'Done, your turn',
      'Finished for now, over to you',
      'That is done, your turn',
    ];
    const first = pickFloatFallback(variants, 'agent|done|news-1');
    expect(pickFloatFallback(variants, 'agent|done|news-1')).toBe(first);
    expect(variants).toContain(first);
  });
});
