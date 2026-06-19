import { describe, expect, it } from 'vitest';
import { SseParser, type SseEvent } from '../src/transports/sseParser.js';

describe('SseParser', () => {
  it('parses standard SSE events across arbitrary chunk boundaries', () => {
    const events: SseEvent[] = [];
    const parser = new SseParser((evt) => events.push(evt));

    parser.push(': keep-alive\n\nevent: message\nid: 42\ndata: {"jsonrpc":"2.0",');
    parser.push('"id":1,"result":{}}\n\n');

    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({
      event: 'message',
      id: '42',
      data: '{"jsonrpc":"2.0","id":1,"result":{}}',
    });
  });

  it('joins multi-line data fields and parses retry', () => {
    const events: SseEvent[] = [];
    const parser = new SseParser((evt) => events.push(evt));

    parser.push('event: custom\r\nretry: 1500\r\ndata: line1\r\ndata: line2\r\n\r\n');

    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({
      event: 'custom',
      retry: 1500,
      data: 'line1\nline2',
    });
  });
});
