import { describe, expect, it } from 'vitest';
import { McpClient } from '../src/protocol/client.js';
import { MemoryTransport } from '../src/transports/memoryTransport.js';
import { DemoMcpServer } from '../src/demo/demoServer.js';

describe('McpClient with DemoMcpServer (in-memory)', () => {
  it('completes initialize handshake, lists tools/resources/prompts, and invokes tools', async () => {
    const [clientTransport, serverTransport] = MemoryTransport.createPair();
    const demo = new DemoMcpServer({ logStderr: () => {} });
    await serverTransport.start();
    demo.attachToTransport(serverTransport);

    const client = new McpClient({ transport: clientTransport });
    const init = await client.connect();
    expect(init.serverInfo.name).toBe('mcpector-demo-server');
    expect(client.handshakeLatencyMs).toBeGreaterThanOrEqual(0);

    const ping = await client.ping();
    expect(ping.result).toEqual({});

    const tools = await client.listAllTools();
    expect(tools.map((t) => t.name)).toContain('calculator');
    expect(tools.map((t) => t.name)).toContain('weather');

    const calc = await client.callTool('calculator', { operation: 'multiply', a: 7, b: 6 });
    expect(calc.result.isError).toBeUndefined();
    expect(calc.result.structuredContent).toEqual({
      operation: 'multiply',
      a: 7,
      b: 6,
      result: 42,
    });

    const resources = await client.listAllResources();
    expect(resources.length).toBeGreaterThanOrEqual(3);
    const readme = await client.readResource('mcpector://demo/readme');
    expect(readme.result.contents[0].text).toContain('MCPector Built-in Demo Server');

    const prompts = await client.listAllPrompts();
    expect(prompts.map((p) => p.name)).toContain('summarize-text');
    const promptRes = await client.getPrompt('summarize-text', {
      text: 'MCP makes AI integrations modular.',
      style: 'executive',
    });
    expect(promptRes.result.messages).toHaveLength(1);

    // Error simulation
    const toolErr = await client.callTool('error-sim', { mode: 'tool-error', message: 'boom' });
    expect(toolErr.result.isError).toBe(true);

    await expect(
      client.callTool('error-sim', { mode: 'rpc-error', message: 'rpc boom' }),
    ).rejects.toThrow('rpc boom');

    const stats = client.traffic.getStats();
    expect(stats.totalFrames).toBeGreaterThan(10);
    expect(stats.errorCount).toBeGreaterThanOrEqual(2);

    await client.close();
  });
});
