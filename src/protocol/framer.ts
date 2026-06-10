import { isJsonRpcMessage, type JsonRpcMessage } from './jsonrpc.js';

export interface FrameParseError {
  raw: string;
  error: Error;
}

export interface NdjsonFramerOptions {
  maxLineBytes?: number;
  onMessage: (message: JsonRpcMessage, raw: string) => void;
  onError?: (err: FrameParseError) => void;
}

const DEFAULT_MAX_LINE_BYTES = 16 * 1024 * 1024; // 16 MiB

export function serializeFrame(message: JsonRpcMessage): string {
  return `${JSON.stringify(message)}\n`;
}

export class NdjsonFramer {
  private buffer = '';
  private readonly maxLineBytes: number;
  private readonly onMessage: (message: JsonRpcMessage, raw: string) => void;
  private readonly onError?: (err: FrameParseError) => void;

  constructor(options: NdjsonFramerOptions) {
    this.maxLineBytes = options.maxLineBytes ?? DEFAULT_MAX_LINE_BYTES;
    this.onMessage = options.onMessage;
    this.onError = options.onError;
  }

  push(chunk: string | Buffer): void {
    const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    this.buffer += text;

    let newlineIndex: number;
    while ((newlineIndex = this.buffer.indexOf('\n')) !== -1) {
      let line = this.buffer.slice(0, newlineIndex);
      this.buffer = this.buffer.slice(newlineIndex + 1);
      if (line.endsWith('\r')) {
        line = line.slice(0, -1);
      }
      this.processLine(line);
    }

    if (Buffer.byteLength(this.buffer, 'utf8') > this.maxLineBytes) {
      const overflow = this.buffer;
      this.buffer = '';
      this.onError?.({
        raw: overflow.slice(0, 256),
        error: new Error(`Frame exceeded maximum line size of ${this.maxLineBytes} bytes`),
      });
    }
  }

  flush(): void {
    if (this.buffer.trim().length > 0) {
      const remaining = this.buffer.replace(/\r$/, '');
      this.buffer = '';
      this.processLine(remaining);
    } else {
      this.buffer = '';
    }
  }

  reset(): void {
    this.buffer = '';
  }

  private processLine(rawLine: string): void {
    const trimmed = rawLine.trim();
    if (!trimmed) return;

    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      this.onError?.({
        raw: trimmed,
        error: err instanceof Error ? err : new Error(String(err)),
      });
      return;
    }

    if (!isJsonRpcMessage(parsed)) {
      this.onError?.({
        raw: trimmed,
        error: new Error('Parsed JSON is not a valid JSON-RPC 2.0 message'),
      });
      return;
    }

    this.onMessage(parsed, trimmed);
  }
}
