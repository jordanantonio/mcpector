import { describe, expect, it } from 'vitest';
import { McpClient } from '../src/protocol/client.js';
import { StdioTransport } from '../src/transports/stdioTransport.js';
import { getDemoServerCommand } from '../src/demo/index.js';

describe('StdioTransport end-to-end against DemoMcpServer', () => {
  it('spawns demoRunner over stdio, captures stderr, executes tools, and closes cleanly', async () => {
    const { command, args } = getDemoServerCommand();
    const transport = new StdioTransport({ command, args });
    const client = new McpClient({ transport, defaultTimeoutMs: 5000 });

    const stderrLines: string[] = [];
    client.on('stderr', (entry) => stderrLines.push(entry.line));

    const init = await client.connect();
    expect(init.serverInfo).toEqual({
      name: 'mcpector-demo-server',
      version: '1.1.0',
    });

    const tools = await client.listAllTools();
    expect(tools).toHaveLength(5);

    const echo = await client.callTool('echo', {
      message: 'hello mcpector',
      uppercase: true,
      repeat: 2,
    });
    expect(echo.result.content[0]).toEqual({
      type: 'text',
      text: 'HELLO MCPECTOR\nHELLO MCPECTOR',
    });

    const slow = await client.callTool('slow-task', { delayMs: 40, label: 'e2e' });
    expect(slow.latencyMs).toBeGreaterThanOrEqual(30);

    const weather = await client.callTool('weather', { city: 'Denver', units: 'fahrenheit' });
    expect(weather.result.structuredContent).toMatchObject({
      city: 'Denver',
      units: 'fahrenheit',
    });

    const res = await client.readResource('mcpector://demo/config.json');
    expect(res.result.contents[0].mimeType).toBe('application/json');

    await client.close();
    expect(transport.isOpen).toBe(false);
    expect(stderrLines.some((l) => l.includes('starting stdio MCP server'))).toBe(true);
  });
});
