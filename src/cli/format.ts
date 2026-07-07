const USE_COLOR = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

export function style(text: string, ...codes: Array<keyof typeof ANSI>): string {
  if (!USE_COLOR || codes.length === 0) return text;
  return `${codes.map((c) => ANSI[c]).join('')}${text}${ANSI.reset}`;
}

export function formatTable(headers: string[], rows: string[][]): string {
  const widths = headers.map((h, col) =>
    Math.max(h.length, ...rows.map((r) => stripAnsi(r[col] ?? '').length)),
  );

  const formatRow = (cols: string[]) =>
    cols
      .map((cell, idx) => {
        const plainLen = stripAnsi(cell ?? '').length;
        const pad = Math.max(0, widths[idx] - plainLen);
        return `${cell ?? ''}${' '.repeat(pad)}`;
      })
      .join('  ');

  const lines: string[] = [];
  lines.push(style(formatRow(headers), 'bold'));
  lines.push(style(widths.map((w) => '─'.repeat(w)).join('  '), 'dim'));
  for (const row of rows) {
    lines.push(formatRow(row));
  }
  return lines.join('\n');
}

export function statusBadge(status: 'pass' | 'warn' | 'fail'): string {
  switch (status) {
    case 'pass':
      return style('PASS', 'bold', 'green');
    case 'warn':
      return style('WARN', 'bold', 'yellow');
    case 'fail':
      return style('FAIL', 'bold', 'red');
  }
}

export function stripAnsi(text: string): string {
  return text.replace(/\x1b\[[0-9;]*m/g, '');
}

export function truncate(text: string, maxLen = 64): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}…`;
}
