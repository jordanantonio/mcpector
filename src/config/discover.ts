import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseToml, type TomlDocument } from './tomlParser.js';

export type ConfigSourceKind = 'mcp-json' | 'claude-desktop' | 'codex-toml';

export interface DiscoveredServer {
  name: string;
  source: ConfigSourceKind;
  sourcePath: string;
  transport: 'stdio' | 'http';
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
}

export interface DiscoverOptions {
  cwd?: string;
  homeDir?: string;
  platform?: NodeJS.Platform;
  extraPaths?: Array<{ source: ConfigSourceKind; filePath: string }>;
}

export function getDefaultConfigPaths(options: DiscoverOptions = {}): Array<{
  source: ConfigSourceKind;
  filePath: string;
}> {
  const cwd = options.cwd ?? process.cwd();
  const home = options.homeDir ?? os.homedir();
  const platform = options.platform ?? process.platform;

  const paths: Array<{ source: ConfigSourceKind; filePath: string }> = [
    { source: 'mcp-json', filePath: path.join(cwd, '.mcp.json') },
  ];

  if (platform === 'darwin') {
    paths.push({
      source: 'claude-desktop',
      filePath: path.join(
        home,
        'Library',
        'Application Support',
        'Claude',
        'claude_desktop_config.json',
      ),
    });
  } else if (platform === 'win32') {
    const appData = process.env.APPDATA ?? path.join(home, 'AppData', 'Roaming');
    paths.push({
      source: 'claude-desktop',
      filePath: path.join(appData, 'Claude', 'claude_desktop_config.json'),
    });
  } else {
    paths.push({
      source: 'claude-desktop',
      filePath: path.join(home, '.config', 'Claude', 'claude_desktop_config.json'),
    });
  }

  paths.push({
    source: 'codex-toml',
    filePath: path.join(home, '.codex', 'config.toml'),
  });

  if (options.extraPaths) {
    paths.push(...options.extraPaths);
  }

  return paths;
}

export function discoverServers(options: DiscoverOptions = {}): DiscoveredServer[] {
  const candidates = getDefaultConfigPaths(options);
  const discovered: DiscoveredServer[] = [];

  for (const { source, filePath } of candidates) {
    if (!fs.existsSync(filePath)) continue;

    let raw: string;
    try {
      raw = fs.readFileSync(filePath, 'utf8');
    } catch {
      continue;
    }

    if (source === 'codex-toml') {
      discovered.push(...parseCodexTomlServers(raw, filePath));
    } else {
      discovered.push(...parseJsonMcpServers(raw, source, filePath));
    }
  }

  return discovered;
}

export function findServerByName(
  name: string,
  options: DiscoverOptions = {},
): DiscoveredServer | undefined {
  const all = discoverServers(options);
  return all.find((s) => s.name === name);
}

export function parseJsonMcpServers(
  raw: string,
  source: ConfigSourceKind,
  sourcePath: string,
): DiscoveredServer[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }

  if (typeof parsed !== 'object' || parsed === null) return [];
  const root = parsed as Record<string, unknown>;
  const map = (root.mcpServers ?? root.servers) as Record<string, unknown> | undefined;
  if (!map || typeof map !== 'object') return [];

  const results: DiscoveredServer[] = [];
  for (const [name, entry] of Object.entries(map)) {
    if (typeof entry !== 'object' || entry === null) continue;
    const cfg = entry as Record<string, unknown>;

    if (typeof cfg.url === 'string' && cfg.url.length > 0) {
      results.push({
        name,
        source,
        sourcePath,
        transport: 'http',
        url: cfg.url,
        headers: toStringMap(cfg.headers),
      });
    } else if (typeof cfg.command === 'string' && cfg.command.length > 0) {
      results.push({
        name,
        source,
        sourcePath,
        transport: 'stdio',
        command: cfg.command,
        args: Array.isArray(cfg.args) ? cfg.args.map(String) : [],
        env: toStringMap(cfg.env),
      });
    }
  }
  return results;
}

export function parseCodexTomlServers(raw: string, sourcePath: string): DiscoveredServer[] {
  const doc = parseToml(raw);
  const servers = doc.mcp_servers;
  if (typeof servers !== 'object' || servers === null || Array.isArray(servers)) {
    return [];
  }

  const results: DiscoveredServer[] = [];
  for (const [name, entry] of Object.entries(servers as TomlDocument)) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) continue;
    const cfg = entry as TomlDocument;

    if (typeof cfg.url === 'string' && cfg.url.length > 0) {
      results.push({
        name,
        source: 'codex-toml',
        sourcePath,
        transport: 'http',
        url: cfg.url,
        headers: toStringMap(cfg.http_headers ?? cfg.headers),
      });
    } else if (typeof cfg.command === 'string' && cfg.command.length > 0) {
      results.push({
        name,
        source: 'codex-toml',
        sourcePath,
        transport: 'stdio',
        command: cfg.command,
        args: Array.isArray(cfg.args) ? cfg.args.map(String) : [],
        env: toStringMap(cfg.env),
      });
    }
  }
  return results;
}

function toStringMap(value: unknown): Record<string, string> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined && v !== null) {
      out[k] = String(v);
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
