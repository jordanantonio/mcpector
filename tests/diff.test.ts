import { describe, expect, it } from 'vitest';
import { diffJson } from '../src/traffic/diff.js';

describe('diffJson', () => {
  it('returns empty diff for identical structures', () => {
    expect(diffJson({ a: 1, b: [true, 'x'] }, { a: 1, b: [true, 'x'] })).toEqual([]);
  });

  it('detects added, removed, and changed nested fields', () => {
    const diffs = diffJson(
      { user: { name: 'Ada', role: 'admin' }, items: [1, 2] },
      { user: { name: 'Grace', active: true }, items: [1, 3, 4] },
    );

    expect(diffs).toEqual([
      { path: '$.items[1]', kind: 'changed', before: 2, after: 3 },
      { path: '$.items[2]', kind: 'added', after: 4 },
      { path: '$.user.active', kind: 'added', after: true },
      { path: '$.user.name', kind: 'changed', before: 'Ada', after: 'Grace' },
      { path: '$.user.role', kind: 'removed', before: 'admin' },
    ]);
  });
});
