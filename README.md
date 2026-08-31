# mcpector

Inspect a Model Context Protocol (MCP) server from the terminal or a local web UI. List capabilities, run tools, read resources, preview prompts and inspect JSON-RPC traffic. Connect to a child process over stdio or to a Streamable HTTP endpoint that returns JSON or server-sent events (SSE).

## Try the demo

Use Node.js 20 or newer and npm. From a source checkout, run the following commands.

```sh
git clone https://github.com/jordanantonio/mcpector.git
cd mcpector
npm ci
npm run build
node bin/mcpector.js --demo
```

The inspector opens at <http://127.0.0.1:6274>. The built-in server runs locally without credentials. Select **calculator** under **Tools**, enter the following arguments and click **Run tool**.

```json
{ "operation": "multiply", "a": 6, "b": 7 }
```

Look for 42 in the result. Open **Traffic** to see the request and response. To exercise error handling, run **error-sim** with `{"mode":"rpc-error"}` or `{"mode":"tool-error"}`. The other demo tools are **echo**, **slow-task** and **weather**. Weather data is simulated.

Press Ctrl+C to stop the inspector. To use the shorter `mcpector` command in the examples below, run `npm link` from the built checkout. You can also replace `mcpector` with `node bin/mcpector.js` throughout.

## CLI

```sh
mcpector list --demo --json
mcpector call calculator --demo --args '{"operation":"add","a":19,"b":23}'
mcpector doctor --demo
mcpector inspect --no-open --port 6300
mcpector --help
```

| Command | Behavior |
| --- | --- |
| `inspect` | Start the web UI with an optional target. Use port 0 to choose a free port. |
| `list` | Print identity, capabilities, tools, resources and prompts. |
| `call <tool>` | Send `--args` as a JSON object. Report result, latency, bytes and estimated tokens. |
| `doctor` | Check handshake speed, identity, ping, schemas, handling of an unknown method and stderr. |
| `profiles` | List saved and discovered targets. |
| `demo` | Run the bundled stdio server for another MCP client. |

Use `--json` with `list`, `call`, `doctor` or `profiles` for scripts. Tool errors and failed doctor checks exit with code 1. Doctor warnings alone exit with code 0. A doctor run sends a deliberately unknown method, so a method-not-found response in the trace is expected. Token counts use a character and punctuation estimate.

### Connect to another server

```sh
# Arguments after -- go directly to the child process.
mcpector inspect -e LOG_LEVEL=debug -- node ./server.js
mcpector list --timeout 5000 -- node ./server.js

# Use the server's Streamable HTTP endpoint.
mcpector inspect --url http://127.0.0.1:3001/mcp
mcpector list --url "$MCP_URL" --token "$MCP_TOKEN" -H 'X-Workspace: example'

# Pick a saved or discovered server by name.
mcpector profiles
mcpector doctor --from-config my-server
```

The CLI checks saved profiles first, then the working directory's `.mcp.json`, the platform-specific Claude Desktop configuration and `~/.codex/config.toml`. Use `--env` and `--header` repeatedly to pass extra values. The default request timeout is 30,000 ms. Individual doctor probes have their own limits.

## Web inspector

- **Demo**, **Stdio**, **HTTP / SSE** and **Configs** select a connection. For stdio arguments containing spaces, enter a JSON string array such as `["/path with spaces/server.js"]`. Save a target to reuse it from Configs. HTTP bearer tokens entered in the UI are omitted from saved profiles.
- **Tools** starts with editable arguments based on schema defaults and required fields. Expand the schema before running a tool. **History** keeps up to 200 calls for the session.
- **Resources** reads a selected URI on demand. **Prompts** previews the messages produced from your arguments without sending them to a model.
- **Traffic** filters up to 3,000 frames. Pin one frame, select a second and click **Compare**. JSON and HAR exports include the full retained trace regardless of filters. HAR entries represent JSON-RPC exchanges using synthetic URLs.
- **Stderr** shows up to 2,000 lines from local processes. **Doctor** runs the protocol checks. **Overview** shows the initialization response.

All tabs connected to one inspector share a single server session. Disconnecting leaves diagnostics available. Connecting to a new target clears the previous traffic, stderr and history.

## Local use and privacy

Keep the inspector on its default loopback address. The bridge has no user authentication and can launch processes as your user. Review commands and discovered configurations before connecting. Tools can modify data or contact external services.

Profiles live in `~/.mcpector/profiles.json` as plain JSON. Profile output, command-line arguments, environment values, traces, stderr and tool results can contain credentials or private data. Review them before sharing.

## Development

```sh
npm ci
npm run typecheck
npm run build
npm test
npm run smoke
```

The build writes the CLI, server and declarations to `dist/` and the Vite bundle to `dist/web/`. Tests compile the server first so the stdio and React integration tests can start real demo processes. The smoke test launches the built inspector on a free port, checks the web assets and demo connection, then shuts it down.

For hot reload, start `node bin/mcpector.js inspect --demo --no-open` after building. Run `npm run dev:web` in another terminal and open the URL Vite prints. Its API proxy targets port 6274. Rebuild and restart the bridge after server changes.

## License

[MIT](LICENSE)
