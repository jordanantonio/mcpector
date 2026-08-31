import { parseCliArgs } from './args.js';
import { runCallCommand } from './commands/call.js';
import { runDemoCommand } from './commands/demo.js';
import { runDoctorCommand } from './commands/doctor.js';
import { runInspectCommand } from './commands/inspect.js';
import { runListCommand } from './commands/list.js';
import { runProfilesCommand } from './commands/profiles.js';
import { style } from './format.js';

export const VERSION = '1.1.0';

const HELP_TEXT = `
${style('mcpector', 'bold', 'cyan')} v${VERSION} — Inspect, test, and debug Model Context Protocol (MCP) servers

${style('USAGE', 'bold')}
  mcpector inspect [options] -- <command> [args...]
  mcpector inspect --url <http-url> [options]
  mcpector --demo [options]
  mcpector list [options] -- <command> [args...]
  mcpector call <tool-name> --args '{"key":"value"}' -- <command> [args...]
  mcpector doctor [options] -- <command> [args...]
  mcpector profiles [--json]
  mcpector demo

${style('COMMANDS', 'bold')}
  inspect    Launch local Web Inspector UI and bridge to an MCP server
  list       List server capabilities, tools, resources, and prompts
  call       Invoke a single MCP tool and print latency + structured output
  doctor     Run protocol compliance checks (handshake, schemas, ping, errors, stderr)
  profiles   Show saved profiles and discovered configs (.mcp.json, Claude Desktop, Codex)
  demo       Run the built-in stdio demo MCP server directly

${style('OPTIONS', 'bold')}
  --demo                 Connect to the built-in demo MCP server
  --url <url>            Connect to a remote Streamable HTTP / SSE MCP server
  --from-config <name>   Load server target from saved profiles or discovered configs
  --args <json>          JSON object of tool arguments (for "call")
  --json                 Output machine-readable JSON
  -p, --port <port>      Web Inspector port (default: 6274)
  --host <host>          Web Inspector host (default: 127.0.0.1)
  --no-open              Do not auto-open the browser in "inspect" mode
  --timeout <ms>         JSON-RPC request timeout in milliseconds
  --token <token>        Bearer auth token for HTTP transport
  -H, --header <k:v>     Extra HTTP header (repeatable)
  -e, --env <K=V>        Extra environment variable for stdio server (repeatable)
  -h, --help             Show this help message
  -v, --version          Show version
`;

export async function runCli(argv: string[]): Promise<number> {
  try {
    const args = parseCliArgs(argv);
    switch (args.command) {
      case 'help':
        console.log(HELP_TEXT.trimStart());
        return 0;
      case 'version':
        console.log(VERSION);
        return 0;
      case 'inspect':
        return await runInspectCommand(args);
      case 'list':
        return await runListCommand(args);
      case 'call':
        return await runCallCommand(args);
      case 'doctor':
        return await runDoctorCommand(args);
      case 'profiles':
        return await runProfilesCommand(args);
      case 'demo':
        return await runDemoCommand();
    }
  } catch (err) {
    console.error(`${style('Error:', 'bold', 'red')} ${(err as Error).message}`);
    return 1;
  }
}
