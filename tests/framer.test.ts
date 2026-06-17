import { describe, expect, it } from 'vitest';
import { NdjsonFramer, serializeFrame } from '../src/protocol/framer.js';
import { createNotification, createRequest, type JsonRpcMessage } from '../src/protocol/jsonrpc.js';

describe('NdjsonFramer', () => {
  it('reconstructs frames split across multiple chunks', () => {
    const received: JsonRpcMessage[] = [];
    const framer = new NdjsonFramer({
      onMessage: (msg) => received.push(msg),
    });

    const raw = serializeFrame(createRequest(1, 'ping'));
    framer.push(raw.slice(0, 10));
    expect(received).toHaveLength(0);

    framer.push(raw.slice(10));
    expect(received).toHaveLength(1);
    expect(received[0]).toEqual({ jsonrpc: '2.0', id: 1, method: 'ping' });
  });

  it('handles CRLF and multiple frames in a single chunk', () => {
    const received: JsonRpcMessage[] = [];
    const framer = new NdjsonFramer({
      onMessage: (msg) => received.push(msg),
    });

    const msg1 = JSON.stringify(createRequest(1, 'tools/list'));
    const msg2 = JSON.stringify(createNotification('notifications/initialized'));
    framer.push(`${msg1}\r\n\r\n${msg2}\n`);

    expect(received).toHaveLength(2);
  });

  it('reports invalid JSON and non-JSON-RPC payloads without crashing', () => {
    const received: JsonRpcMessage[] = [];
    const errors: string[] = [];
    const framer = new NdjsonFramer({
      onMessage: (msg) => received.push(msg),
      onError: ({ error }) => errors.push(error.message),
    });

    framer.push('not json\n{"hello":"world"}\n{"jsonrpc":"2.0","id":2,"result":{}}\n');

    expect(errors).toHaveLength(2);
    expect(received).toHaveLength(1);
  });

  it('flushes trailing line without newline', () => {
    const received: JsonRpcMessage[] = [];
    const framer = new NdjsonFramer({
      onMessage: (msg) => received.push(msg),
    });

    framer.push('{"jsonrpc":"2.0","id":9,"result":{"ok":true}}');
    expect(received).toHaveLength(0);
    framer.flush();
    expect(received).toHaveLength(1);
  });
});
