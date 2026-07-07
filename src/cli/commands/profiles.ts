import { discoverServers } from '../../config/discover.js';
import { ProfileStore } from '../../config/profiles.js';
import type { ParsedCliArgs } from '../args.js';
import { formatTable, style } from '../format.js';

export async function runProfilesCommand(args: ParsedCliArgs): Promise<number> {
  const discovered = discoverServers();
  const saved = new ProfileStore().list();

  if (args.json) {
    process.stdout.write(`${JSON.stringify({ saved, discovered }, null, 2)}\n`);
    return 0;
  }

  console.log(style(`Saved Profiles (${saved.length})`, 'bold'));
  if (saved.length === 0) {
    console.log(style('  (none saved in ~/.mcpector/profiles.json)', 'dim'));
  } else {
    const rows = saved.map((p) => [
      style(p.name, 'cyan'),
      p.transport,
      p.transport === 'http' ? (p.url ?? '-') : [p.command, ...(p.args ?? [])].join(' '),
    ]);
    console.log(formatTable(['NAME', 'TRANSPORT', 'TARGET'], rows));
  }

  console.log('');
  console.log(style(`Discovered MCP Configs (${discovered.length})`, 'bold'));
  if (discovered.length === 0) {
    console.log(style('  (none found in .mcp.json, Claude Desktop, or ~/.codex/config.toml)', 'dim'));
  } else {
    const rows = discovered.map((d) => [
      style(d.name, 'cyan'),
      d.source,
      d.transport,
      d.transport === 'http' ? (d.url ?? '-') : [d.command, ...(d.args ?? [])].join(' '),
    ]);
    console.log(formatTable(['NAME', 'SOURCE', 'TRANSPORT', 'TARGET'], rows));
  }

  return 0;
}
