import { afterEach, describe, expect, it } from 'vitest';
import { startInspectorServer, type InspectorServerHandle } from '../src/server/app.js';

describe('Inspector HTTP Bridge API', () => {
  let handle: InspectorServerHandle | undefined;

  afterEach(async () => {
    if (handle) {
      await handle.close();
      handle = undefined;
    }
  });

  it('restricts browser access to the inspector origin', async () => {
    handle = await startInspectorServer({ port: 0 });
    const url = handle.url + '/api/status';
    expect((await fetch(url, { headers: { Origin: handle.url } })).status).toBe(200);
    expect((await fetch(url, { headers: { Origin: 'https://example.org' } })).status).toBe(403);
    expect((await fetch(url, { headers: { Origin: 'null' } })).status).toBe(403);
  });

  it('preserves the active demo when a replacement target is invalid', async () => {
    handle = await startInspectorServer({ port: 0, initialConnection: { mode: 'demo' } });
    for (const body of [{ mode: 'unknown' }, { mode: 'stdio' }, { mode: 'http', url: 'bad' }]) {
      const result = await fetch(handle.url + '/api/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      expect(result.status).toBe(400);
    }
    expect(handle.session.getStatus()).toMatchObject({ connected: true, mode: 'demo' });
  });

  it('connects to demo server, invokes tools, runs doctor, and exports traffic', async () => {
    handle = await startInspectorServer({ port: 0, host: '127.0.0.1' });

    const connectRes = await fetch(`${handle.url}/api/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'demo' }),
    });
    expect(connectRes.status).toBe(200);
    const status = (await connectRes.json()) as {
      connected: boolean;
      initializeResult: { serverInfo: { name: string } };
    };
    expect(status.connected).toBe(true);
    expect(status.initializeResult.serverInfo.name).toBe('mcpector-demo-server');

    const toolsRes = await fetch(`${handle.url}/api/tools`);
    const toolsJson = (await toolsRes.json()) as { tools: Array<{ name: string }> };
    expect(toolsJson.tools.map((t) => t.name)).toContain('calculator');

    const callRes = await fetch(`${handle.url}/api/tools/call`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'calculator',
        arguments: { operation: 'add', a: 19, b: 23 },
      }),
    });
    const callEntry = (await callRes.json()) as {
      isError: boolean;
      result: { structuredContent: { result: number } };
    };
    expect(callEntry.isError).toBe(false);
    expect(callEntry.result.structuredContent.result).toBe(42);

    const doctorRes = await fetch(`${handle.url}/api/doctor`, { method: 'POST' });
    const doctorReport = (await doctorRes.json()) as { overall: string; passed: number };
    expect(doctorReport.overall).toBe('pass');
    expect(doctorReport.passed).toBe(6);

    const harRes = await fetch(`${handle.url}/api/traffic/export?format=har`);
    const har = (await harRes.json()) as { log: { version: string; entries: unknown[] } };
    expect(har.log.version).toBe('1.2');
    expect(har.log.entries.length).toBeGreaterThan(3);
  });
});
