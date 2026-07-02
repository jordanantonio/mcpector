import { describe, expect, it } from 'vitest';
import { McpClient } from '../src/protocol/client.js';
import { MemoryTransport } from '../src/transports/memoryTransport.js';
import { DemoMcpServer } from '../src/demo/demoServer.js';
import { runDoctor } from '../src/doctor/runner.js';

describe('Doctor compliance suite', () => {
  it('passes all 6 checks against a healthy DemoMcpServer', async () => {
    const [clientTransport, serverTransport] = MemoryTransport.createPair();
    const demo = new DemoMcpServer({ logStderr: () => {} });
    await serverTransport.start();
    demo.attachToTransport(serverTransport);

    const client = new McpClient({ transport: clientTransport });
    const report = await runDoctor(client, { target: 'demo-memory' });

    expect(report.overall).toBe('pass');
    expect(report.failed).toBe(0);
    expect(report.warnings).toBe(0);
    expect(report.passed).toBe(6);
    expect(report.checks.map((c) => c.id)).toEqual([
      'handshake-speed',
      'server-identity',
      'ping-responsiveness',
      'tool-schemas',
      'error-handling',
      'stderr-cleanliness',
    ]);

    await client.close();
  });

  it('flags warnings when stderr contains exception/error noise', async () => {
    const [clientTransport, serverTransport] = MemoryTransport.createPair();
    const demo = new DemoMcpServer({ logStderr: () => {} });
    await serverTransport.start();
    demo.attachToTransport(serverTransport);

    const client = new McpClient({ transport: clientTransport });
    const report = await runDoctor(client, {
      target: 'noisy-server',
      stderrLines: ['[info] boot ok', 'Unhandled Exception: boom'],
    });

    expect(report.overall).toBe('warn');
    expect(report.warnings).toBe(1);
    const stderrCheck = report.checks.find((c) => c.id === 'stderr-cleanliness');
    expect(stderrCheck?.status).toBe('warn');

    await client.close();
  });
});
