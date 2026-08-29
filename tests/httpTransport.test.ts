import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { HttpTransport } from '../src/transports/httpTransport.js';
import { McpClient } from '../src/protocol/client.js';
import { createSuccessResponse, isJsonRpcRequest } from '../src/protocol/jsonrpc.js';

describe('HttpTransport', () => {
  let server: http.Server | undefined;

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = undefined;
    }
  });

  it('propagates failed HTTP sends without issuing a second cancellation request', async () => {
    let requests = 0;
    const transport = new HttpTransport({
      url: 'https://example.invalid',
      fetchImpl: async () => {
        requests++;
        return new Response('denied', { status: 403 });
      },
    });
    const client = new McpClient({ transport });
    await expect(client.connect()).rejects.toThrow('HTTP 403');
    expect(requests).toBe(1);
    await client.close();
  });

  it('times out while waiting for HTTP headers', async () => {
    const transport = new HttpTransport({
      url: 'https://example.invalid',
      fetchImpl: async (_url, init) => new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('closed')));
      }),
    });
    const client = new McpClient({ transport, defaultTimeoutMs: 25 });
    try {
      await expect(client.connect()).rejects.toThrow('timed out');
    } finally {
      await client.close();
    }
  });

  it('communicates over JSON and SSE responses with auth and session headers', async () => {
    let observedAuth: string | undefined;
    let observedSessionOnSecondCall: string | undefined;
    let deleteCalled = false;

    server = http.createServer((req, res) => {
      if (req.method === 'DELETE') {
        deleteCalled = req.headers['mcp-session-id'] === 'sess-123';
        res.writeHead(204).end();
        return;
      }

      observedAuth = req.headers['authorization'];
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!isJsonRpcRequest(body)) {
          res.writeHead(202).end();
          return;
        }

        if (body.method === 'initialize') {
          res.writeHead(200, {
            'Content-Type': 'application/json',
            'Mcp-Session-Id': 'sess-123',
          });
          res.end(
            JSON.stringify(
              createSuccessResponse(body.id, {
                protocolVersion: '2025-03-26',
                capabilities: { tools: {} },
                serverInfo: { name: 'http-mock', version: '1.0.0' },
              }),
            ),
          );
          return;
        }

        if (body.method === 'tools/list') {
          observedSessionOnSecondCall = req.headers['mcp-session-id'] as string | undefined;
          res.writeHead(200, {
            'Content-Type': 'text/event-stream',
          });
          const payload = JSON.stringify(
            createSuccessResponse(body.id, {
              tools: [{ name: 'remote_echo', inputSchema: { type: 'object' } }],
            }),
          );
          res.write(`event: message\ndata: ${payload}\n\n`);
          res.end();
        }
      });
    });

    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected port');

    const transport = new HttpTransport({
      url: `http://127.0.0.1:${address.port}/mcp`,
      authToken: 'secret-token',
    });
    const client = new McpClient({ transport });

    const init = await client.connect();
    expect(init.serverInfo.name).toBe('http-mock');
    expect(observedAuth).toBe('Bearer secret-token');
    expect(transport.currentSessionId).toBe('sess-123');

    const { result } = await client.listTools();
    expect(observedSessionOnSecondCall).toBe('sess-123');
    expect(result.tools).toHaveLength(1);
    expect(result.tools[0].name).toBe('remote_echo');

    await client.close();
    expect(deleteCalled).toBe(true);
  });
});
