import { findServerByName } from '../config/discover.js';
import { ProfileStore } from '../config/profiles.js';
import { getDemoServerCommand } from '../demo/index.js';
import { HttpTransport } from '../transports/httpTransport.js';
import { StdioTransport } from '../transports/stdioTransport.js';
import type { McpTransport } from '../transports/types.js';
import type { ConnectRequest } from '../server/sessionManager.js';
import type { ParsedCliArgs } from './args.js';

export function resolveConnectRequest(args: ParsedCliArgs): ConnectRequest | undefined {
  if (args.demo) {
    return { mode: 'demo' };
  }

  if (args.url) {
    return {
      mode: 'http',
      url: args.url,
      headers: Object.keys(args.headers).length > 0 ? args.headers : undefined,
      authToken: args.authToken,
    };
  }

  if (args.fromConfig) {
    const profileStore = new ProfileStore();
    const saved = profileStore.get(args.fromConfig);
    if (saved) {
      if (saved.transport === 'http' && saved.url) {
        return {
          mode: 'http',
          url: saved.url,
          headers: { ...(saved.headers ?? {}), ...args.headers },
          authToken: args.authToken,
        };
      }
      if (saved.transport === 'stdio' && saved.command) {
        return {
          mode: 'stdio',
          command: saved.command,
          args: saved.args ?? [],
          env: { ...(saved.env ?? {}), ...args.env },
        };
      }
    }

    const discovered = findServerByName(args.fromConfig);
    if (!discovered) {
      throw new Error(
        `No MCP server named "${args.fromConfig}" found in saved profiles, .mcp.json, claude_desktop_config.json, or ~/.codex/config.toml`,
      );
    }

    if (discovered.transport === 'http' && discovered.url) {
      return {
        mode: 'http',
        url: discovered.url,
        headers: { ...(discovered.headers ?? {}), ...args.headers },
        authToken: args.authToken,
      };
    }

    if (discovered.command) {
      return {
        mode: 'stdio',
        command: discovered.command,
        args: discovered.args ?? [],
        env: { ...(discovered.env ?? {}), ...args.env },
      };
    }
  }

  if (args.passthroughCommand) {
    return {
      mode: 'stdio',
      command: args.passthroughCommand,
      args: args.passthroughArgs,
      env: Object.keys(args.env).length > 0 ? args.env : undefined,
    };
  }

  return undefined;
}

export function createTransportFromArgs(args: ParsedCliArgs): McpTransport {
  const req = resolveConnectRequest(args);
  if (!req) {
    throw new Error(
      'No target MCP server specified. Pass `-- <command> [args...]`, `--url <http-url>`, `--from-config <name>`, or `--demo`.',
    );
  }

  if (req.mode === 'demo') {
    const { command, args: demoArgs } = getDemoServerCommand();
    return new StdioTransport({ command, args: demoArgs });
  }
  if (req.mode === 'http') {
    return new HttpTransport({
      url: req.url,
      headers: req.headers,
      authToken: req.authToken,
    });
  }
  return new StdioTransport({
    command: req.command,
    args: req.args,
    env: req.env,
    cwd: req.cwd,
  });
}
