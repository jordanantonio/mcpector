export type DiffKind = 'added' | 'removed' | 'changed';

export interface JsonDiffEntry {
  path: string;
  kind: DiffKind;
  before?: unknown;
  after?: unknown;
}

export function diffJson(before: unknown, after: unknown, path = '$'): JsonDiffEntry[] {
  if (Object.is(before, after)) {
    return [];
  }

  if (
    before === null ||
    after === null ||
    typeof before !== 'object' ||
    typeof after !== 'object' ||
    Array.isArray(before) !== Array.isArray(after)
  ) {
    return [{ path, kind: 'changed', before, after }];
  }

  const diffs: JsonDiffEntry[] = [];

  if (Array.isArray(before) && Array.isArray(after)) {
    const maxLen = Math.max(before.length, after.length);
    for (let i = 0; i < maxLen; i++) {
      const elemPath = `${path}[${i}]`;
      if (i >= before.length) {
        diffs.push({ path: elemPath, kind: 'added', after: after[i] });
      } else if (i >= after.length) {
        diffs.push({ path: elemPath, kind: 'removed', before: before[i] });
      } else {
        diffs.push(...diffJson(before[i], after[i], elemPath));
      }
    }
    return diffs;
  }

  const beforeObj = before as Record<string, unknown>;
  const afterObj = after as Record<string, unknown>;
  const keys = new Set([...Object.keys(beforeObj), ...Object.keys(afterObj)]);

  for (const key of Array.from(keys).sort()) {
    const childPath = `${path}.${key}`;
    const hasBefore = key in beforeObj;
    const hasAfter = key in afterObj;
    if (!hasBefore && hasAfter) {
      diffs.push({ path: childPath, kind: 'added', after: afterObj[key] });
    } else if (hasBefore && !hasAfter) {
      diffs.push({ path: childPath, kind: 'removed', before: beforeObj[key] });
    } else {
      diffs.push(...diffJson(beforeObj[key], afterObj[key], childPath));
    }
  }

  return diffs;
}
