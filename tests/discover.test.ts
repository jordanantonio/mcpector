import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseToml } from '../src/config/tomlParser.js';
import { discoverServers, findServerByName } from '../src/config/discover.js';

describe('Config discovery and TOML parser', () => {
  const tempDirs: string[] = [];

  function makeTempDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcpector-cfg-'));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('parses Codex TOML mcp_servers tables with args and inline env', () => {
    const parsed = parseToml(`
      # Codex config
      model = "gpt-5"

      [mcp_servers.github]
      command = "npx"
      args = ["-y", "@modelcontextprotocol/server-github"]
      env = { GITHUB_TOKEN = "abc123" }

      [mcp_servers.remote_api]
      url = "https://mcp.example.com/sse"
      http_headers = { Authorization = "Bearer tok" }
    `);

    const servers = parsed.mcp_servers as Record<string, Record<string, unknown>>;
    expect(servers.github.command).toBe('npx');
    expect(servers.github.args).toEqual(['-y', '@modelcontextprotocol/server-github']);
    expect(servers.github.env).toEqual({ GITHUB_TOKEN: 'abc123' });
    expect(servers.remote_api.url).toBe('https://mcp.example.com/sse');
  });

  it('discovers servers across .mcp.json, claude_desktop_config.json, and codex config.toml', () => {
    const cwd = makeTempDir();
    const home = makeTempDir();

    fs.writeFileSync(
      path.join(cwd, '.mcp.json'),
      JSON.stringify({
        mcpServers: {
          local_fs: { command: 'npx', args: ['-y', '@mcp/fs', '/tmp'] },
        },
      }),
    );

    const claudeDir = path.join(home, 'Library', 'Application Support', 'Claude');
    fs.mkdirSync(claudeDir, { recursive: true });
    fs.writeFileSync(
      path.join(claudeDir, 'claude_desktop_config.json'),
      JSON.stringify({
        mcpServers: {
          sqlite: { command: 'uvx', args: ['mcp-server-sqlite'] },
        },
      }),
    );

    const codexDir = path.join(home, '.codex');
    fs.mkdirSync(codexDir, { recursive: true });
    fs.writeFileSync(
      path.join(codexDir, 'config.toml'),
      `
[mcp_servers.linear]
url = "https://mcp.linear.app/sse"
`,
    );

    const discovered = discoverServers({ cwd, homeDir: home, platform: 'darwin' });
    expect(discovered).toHaveLength(3);
    expect(discovered.map((d) => `${d.name}:${d.source}`)).toEqual([
      'local_fs:mcp-json',
      'sqlite:claude-desktop',
      'linear:codex-toml',
    ]);

    const found = findServerByName('linear', { cwd, homeDir: home, platform: 'darwin' });
    expect(found?.transport).toBe('http');
    expect(found?.url).toBe('https://mcp.linear.app/sse');
  });
});
