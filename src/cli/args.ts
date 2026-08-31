export type CliCommand =
  | 'inspect'
  | 'list'
  | 'call'
  | 'doctor'
  | 'demo'
  | 'profiles'
  | 'help'
  | 'version';

export interface ParsedCliArgs {
  command: CliCommand;
  positionals: string[];
  passthroughCommand?: string;
  passthroughArgs: string[];
  url?: string;
  demo: boolean;
  fromConfig?: string;
  argsJson?: string;
  json: boolean;
  port: number;
  host: string;
  noOpen: boolean;
  timeoutMs?: number;
  authToken?: string;
  headers: Record<string, string>;
  env: Record<string, string>;
}

const KNOWN_COMMANDS = new Set<string>([
  'inspect',
  'list',
  'call',
  'doctor',
  'demo',
  'profiles',
  'help',
]);

export function parseCliArgs(argv: string[]): ParsedCliArgs {
  const dashDashIndex = argv.indexOf('--');
  const mainArgs = dashDashIndex === -1 ? argv : argv.slice(0, dashDashIndex);
  const passthrough = dashDashIndex === -1 ? [] : argv.slice(dashDashIndex + 1);

  const result: ParsedCliArgs = {
    command: 'inspect',
    positionals: [],
    passthroughCommand: passthrough[0],
    passthroughArgs: passthrough.slice(1),
    demo: false,
    json: false,
    port: 6274,
    host: '127.0.0.1',
    noOpen: false,
    headers: {},
    env: {},
  };

  let commandSet = false;

  for (let i = 0; i < mainArgs.length; i++) {
    const token = mainArgs[i];

    if (token === '-h' || token === '--help') {
      result.command = 'help';
      return result;
    }
    if (token === '-v' || token === '--version') {
      result.command = 'version';
      return result;
    }
    if (token === '--demo') {
      result.demo = true;
      continue;
    }
    if (token === '--json') {
      result.json = true;
      continue;
    }
    if (token === '--no-open') {
      result.noOpen = true;
      continue;
    }
    if (token === '--url' && mainArgs[i + 1]) {
      result.url = mainArgs[++i];
      continue;
    }
    if (token === '--from-config' && mainArgs[i + 1]) {
      result.fromConfig = mainArgs[++i];
      continue;
    }
    if (token === '--args' && mainArgs[i + 1]) {
      result.argsJson = mainArgs[++i];
      continue;
    }
    if ((token === '-p' || token === '--port') && mainArgs[i + 1]) {
      const parsed = Number(mainArgs[++i]);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
        throw new Error('Expected a port from 0 to 65535');
      }
      result.port = parsed;
      continue;
    }
    if (token === '--host' && mainArgs[i + 1]) {
      result.host = mainArgs[++i];
      continue;
    }
    if (token === '--timeout' && mainArgs[i + 1]) {
      const parsed = Number(mainArgs[++i]);
      if (!Number.isSafeInteger(parsed) || parsed <= 0) throw new Error('Expected a positive timeout in ms');
      result.timeoutMs = parsed;
      continue;
    }
    if (token === '--token' && mainArgs[i + 1]) {
      result.authToken = mainArgs[++i];
      continue;
    }
    if ((token === '-H' || token === '--header') && mainArgs[i + 1]) {
      const raw = mainArgs[++i];
      const idx = raw.indexOf(':');
      if (idx > 0) {
        result.headers[raw.slice(0, idx).trim()] = raw.slice(idx + 1).trim();
      }
      continue;
    }
    if ((token === '-e' || token === '--env') && mainArgs[i + 1]) {
      const raw = mainArgs[++i];
      const idx = raw.indexOf('=');
      if (idx > 0) {
        result.env[raw.slice(0, idx).trim()] = raw.slice(idx + 1);
      }
      continue;
    }

    if (!commandSet && !token.startsWith('-') && KNOWN_COMMANDS.has(token)) {
      result.command = token as CliCommand;
      commandSet = true;
      continue;
    }

    if (token.startsWith('-')) throw new Error('Unknown option or missing value: ' + token);
    if (result.command !== 'call' || result.positionals.length) {
      throw new Error('Unexpected argument: ' + token + '. Use -- before a server command.');
    }
    result.positionals.push(token);
  }

  // If no subcommand and no target flags at all, show help
  if (
    !commandSet &&
    !result.demo &&
    !result.url &&
    !result.fromConfig &&
    !result.passthroughCommand &&
    result.positionals.length === 0
  ) {
    result.command = 'help';
  }

  return result;
}
