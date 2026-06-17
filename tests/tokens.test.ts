import { describe, expect, it } from 'vitest';
import { estimateTokens, formatBytes, measurePayload } from '../src/protocol/tokens.js';

describe('Token and payload metrics', () => {
  it('estimates tokens for strings and objects', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('hello world')).toBeGreaterThan(0);
    expect(estimateTokens({ tool: 'calculator', args: { a: 1, b: 2 } })).toBeGreaterThan(5);
  });

  it('measures payload bytes and formats byte sizes', () => {
    const metrics = measurePayload({ message: 'hi' });
    expect(metrics.bytes).toBe(16);
    expect(metrics.characters).toBe(16);
    expect(metrics.estimatedTokens).toBeGreaterThan(0);

    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(2 * 1024 * 1024)).toBe('2.00 MB');
  });
});
