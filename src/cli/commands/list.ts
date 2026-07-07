import { McpClient } from '../../protocol/client.js';
import type { ParsedCliArgs } from '../args.js';
import { formatTable, style, truncate } from '../format.js';
import { createTransportFromArgs } from '../resolveTarget.js';

export async function runListCommand(args: ParsedCliArgs): Promise<number> {
  const transport = createTransportFromArgs(args);
  const client = new McpClient({
    transport,
    defaultTimeoutMs: args.timeoutMs ?? 30_000,
  });

  try {
    const init = await client.connect();
    const tools = init.capabilities.tools ? await client.listAllTools() : [];
    const resources = init.capabilities.resources ? await client.listAllResources() : [];
    const prompts = init.capabilities.prompts ? await client.listAllPrompts() : [];

    if (args.json) {
      process.stdout.write(
        `${JSON.stringify(
          {
            serverInfo: init.serverInfo,
            protocolVersion: init.protocolVersion,
            capabilities: init.capabilities,
            handshakeLatencyMs: client.handshakeLatencyMs,
            tools,
            resources,
            prompts,
          },
          null,
          2,
        )}\n`,
      );
      return 0;
    }

    const caps = Object.keys(init.capabilities).join(', ') || 'none';
    console.log(
      `${style(init.serverInfo.name, 'bold', 'cyan')} ${style(`v${init.serverInfo.version}`, 'dim')}  ` +
        `MCP ${init.protocolVersion}  ${style(`(${client.handshakeLatencyMs ?? 0}ms)`, 'dim')}`,
    );
    console.log(`${style('Capabilities:', 'bold')} ${caps}\n`);

    console.log(style(`Tools (${tools.length})`, 'bold'));
    if (tools.length === 0) {
      console.log(style('  (none)', 'dim'));
    } else {
      const rows = tools.map((t) => {
        const req = (t.inputSchema.required ?? []).join(', ') || '-';
        return [style(t.name, 'cyan'), req, truncate(t.description ?? '-', 70)];
      });
      console.log(formatTable(['NAME', 'REQUIRED ARGS', 'DESCRIPTION'], rows));
    }

    console.log('');
    console.log(style(`Resources (${resources.length})`, 'bold'));
    if (resources.length === 0) {
      console.log(style('  (none)', 'dim'));
    } else {
      const rows = resources.map((r) => [
        style(r.uri, 'cyan'),
        r.mimeType ?? '-',
        truncate(r.description ?? r.name, 60),
      ]);
      console.log(formatTable(['URI', 'MIME TYPE', 'DESCRIPTION'], rows));
    }

    console.log('');
    console.log(style(`Prompts (${prompts.length})`, 'bold'));
    if (prompts.length === 0) {
      console.log(style('  (none)', 'dim'));
    } else {
      const rows = prompts.map((p) => {
        const argNames = (p.arguments ?? [])
          .map((a) => (a.required ? `${a.name}*` : a.name))
          .join(', ');
        return [style(p.name, 'cyan'), argNames || '-', truncate(p.description ?? '-', 60)];
      });
      console.log(formatTable(['NAME', 'ARGUMENTS', 'DESCRIPTION'], rows));
    }

    return 0;
  } finally {
    await client.close();
  }
}
