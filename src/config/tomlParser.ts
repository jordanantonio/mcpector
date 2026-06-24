export type TomlValue =
  | string
  | number
  | boolean
  | TomlValue[]
  | { [key: string]: TomlValue };

export type TomlDocument = { [key: string]: TomlValue };

export function parseToml(input: string): TomlDocument {
  const root: TomlDocument = {};
  let currentTable: TomlDocument = root;

  const lines = input.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = stripComment(rawLine).trim();
    if (!line) continue;

    if (line.startsWith('[') && line.endsWith(']') && !line.startsWith('[[')) {
      const header = line.slice(1, -1).trim();
      const segments = splitTableKey(header);
      currentTable = ensureTable(root, segments);
      continue;
    }

    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;

    const rawKey = line.slice(0, eqIdx).trim();
    const rawVal = line.slice(eqIdx + 1).trim();
    const key = unquoteKey(rawKey);
    currentTable[key] = parseValue(rawVal);
  }

  return root;
}

function stripComment(line: string): string {
  let inDouble = false;
  let inSingle = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '\\' && inDouble) {
      i++;
      continue;
    }
    if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '#' && !inDouble && !inSingle) {
      return line.slice(0, i);
    }
  }
  return line;
}

function splitTableKey(header: string): string[] {
  const parts: string[] = [];
  let current = '';
  let inQuotes = false;
  let quoteChar = '';

  for (let i = 0; i < header.length; i++) {
    const ch = header[i];
    if ((ch === '"' || ch === "'") && (!inQuotes || ch === quoteChar)) {
      inQuotes = !inQuotes;
      quoteChar = inQuotes ? ch : '';
    } else if (ch === '.' && !inQuotes) {
      parts.push(unquoteKey(current.trim()));
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim().length > 0) {
    parts.push(unquoteKey(current.trim()));
  }
  return parts;
}

function unquoteKey(key: string): string {
  if (
    (key.startsWith('"') && key.endsWith('"')) ||
    (key.startsWith("'") && key.endsWith("'"))
  ) {
    return key.slice(1, -1);
  }
  return key;
}

function ensureTable(root: TomlDocument, segments: string[]): TomlDocument {
  let cursor: TomlDocument = root;
  for (const seg of segments) {
    const existing = cursor[seg];
    if (typeof existing === 'object' && existing !== null && !Array.isArray(existing)) {
      cursor = existing as TomlDocument;
    } else {
      const next: TomlDocument = {};
      cursor[seg] = next;
      cursor = next;
    }
  }
  return cursor;
}

function parseValue(raw: string): TomlValue {
  if (raw === 'true') return true;
  if (raw === 'false') return false;

  if (raw.startsWith('"') && raw.endsWith('"')) {
    try {
      return JSON.parse(raw) as string;
    } catch {
      return raw.slice(1, -1);
    }
  }

  if (raw.startsWith("'") && raw.endsWith("'")) {
    return raw.slice(1, -1);
  }

  if (raw.startsWith('[') && raw.endsWith(']')) {
    const inner = raw.slice(1, -1).trim();
    if (!inner) return [];
    return splitTopLevel(inner, ',').map((item) => parseValue(item.trim()));
  }

  if (raw.startsWith('{') && raw.endsWith('}')) {
    const inner = raw.slice(1, -1).trim();
    const obj: TomlDocument = {};
    if (!inner) return obj;
    for (const pair of splitTopLevel(inner, ',')) {
      const eq = pair.indexOf('=');
      if (eq === -1) continue;
      const k = unquoteKey(pair.slice(0, eq).trim());
      const v = parseValue(pair.slice(eq + 1).trim());
      obj[k] = v;
    }
    return obj;
  }

  if (/^[+-]?\d+(\.\d+)?$/.test(raw)) {
    return Number(raw);
  }

  return raw;
}

function splitTopLevel(input: string, delimiter: string): string[] {
  const items: string[] = [];
  let current = '';
  let inDouble = false;
  let inSingle = false;
  let depth = 0;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '\\' && inDouble) {
      current += ch;
      if (i + 1 < input.length) current += input[++i];
      continue;
    }
    if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (!inDouble && !inSingle) {
      if (ch === '[' || ch === '{') depth++;
      else if (ch === ']' || ch === '}') depth--;
      else if (ch === delimiter && depth === 0) {
        if (current.trim().length > 0) items.push(current);
        current = '';
        continue;
      }
    }
    current += ch;
  }
  if (current.trim().length > 0) {
    items.push(current);
  }
  return items;
}
