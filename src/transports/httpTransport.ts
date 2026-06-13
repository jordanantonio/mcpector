import { EventEmitter } from 'node:events';
import { isJsonRpcMessage, type JsonRpcMessage } from '../protocol/jsonrpc.js';
import { SseParser } from './sseParser.js';
import type { McpTransport, TransportEvents } from './types.js';

export interface HttpTransportOptions {
  url: string;
  headers?: Record<string, string>;
  authToken?: string;
  fetchImpl?: typeof fetch;
}

export class HttpTransport implements McpTransport {
  public readonly kind = 'http' as const;
  public readonly label: string;

  private readonly url: string;
  private readonly baseHeaders: Record<string, string>;
  private readonly fetchImpl: typeof fetch;

  private sessionId?: string;
  private open = false;
  private readonly abortControllers = new Set<AbortController>();
  private readonly emitter = new EventEmitter();

  constructor(options: HttpTransportOptions) {
    this.url = options.url;
    this.label = options.url;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.baseHeaders = {
      ...(options.headers ?? {}),
    };
    if (options.authToken && !this.hasHeader('authorization')) {
      this.baseHeaders['Authorization'] = `Bearer ${options.authToken}`;
    }
  }

  get isOpen(): boolean {
    return this.open;
  }

  get currentSessionId(): string | undefined {
    return this.sessionId;
  }

  async start(): Promise<void> {
    if (this.open) return;
    // Validate URL format early
    new URL(this.url);
    this.open = true;
  }

  async send(message: JsonRpcMessage): Promise<void> {
    if (!this.open) {
      throw new Error('HttpTransport is not open');
    }

    const controller = new AbortController();
    this.abortControllers.add(controller);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...this.baseHeaders,
    };
    if (this.sessionId) {
      headers['Mcp-Session-Id'] = this.sessionId;
    }

    try {
      const response = await this.fetchImpl(this.url, {
        method: 'POST',
        headers,
        body: JSON.stringify(message),
        signal: controller.signal,
      });

      const returnedSession = response.headers.get('mcp-session-id');
      if (returnedSession) {
        this.sessionId = returnedSession;
      }

      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');
        throw new Error(
          `HTTP ${response.status} ${response.statusText}${bodyText ? `: ${bodyText.slice(0, 200)}` : ''}`,
        );
      }

      // 202 Accepted / 204 No Content (typical for notifications)
      if (response.status === 202 || response.status === 204) {
        return;
      }

      const contentType = response.headers.get('content-type') ?? '';

      if (contentType.includes('text/event-stream')) {
        await this.consumeSseResponse(response);
      } else if (contentType.includes('application/json')) {
        const raw = await response.text();
        if (raw.trim().length > 0) {
          this.handleIncomingJson(raw);
        }
      } else {
        const raw = await response.text();
        if (raw.trim().startsWith('{') || raw.trim().startsWith('[')) {
          this.handleIncomingJson(raw);
        }
      }
    } finally {
      this.abortControllers.delete(controller);
    }
  }

  async close(): Promise<void> {
    if (!this.open) return;
    this.open = false;

    for (const controller of this.abortControllers) {
      controller.abort();
    }
    this.abortControllers.clear();

    if (this.sessionId) {
      try {
        await this.fetchImpl(this.url, {
          method: 'DELETE',
          headers: {
            ...this.baseHeaders,
            'Mcp-Session-Id': this.sessionId,
          },
        });
      } catch {
        // Best-effort session termination
      }
      this.sessionId = undefined;
    }

    this.emitter.emit('close', { reason: 'closed' });
  }

  on<K extends keyof TransportEvents>(event: K, listener: TransportEvents[K]): () => void {
    this.emitter.on(event, listener);
    return () => {
      this.emitter.off(event, listener);
    };
  }

  private hasHeader(nameLower: string): boolean {
    return Object.keys(this.baseHeaders).some((k) => k.toLowerCase() === nameLower);
  }

  private async consumeSseResponse(response: Response): Promise<void> {
    if (!response.body) return;

    const parser = new SseParser((evt) => {
      if (evt.event === 'message' || evt.event === 'jsonrpc') {
        this.handleIncomingJson(evt.data);
      }
    });

    const reader = response.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          parser.push(value);
        }
      }
      parser.flush();
    } finally {
      reader.releaseLock();
    }
  }

  private handleIncomingJson(raw: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      this.emitter.emit(
        'error',
        new Error(`Invalid JSON from HTTP server: ${(err as Error).message}`),
      );
      return;
    }

    const items = Array.isArray(parsed) ? parsed : [parsed];
    for (const item of items) {
      if (isJsonRpcMessage(item)) {
        this.emitter.emit('message', item, JSON.stringify(item));
      } else {
        this.emitter.emit('error', new Error('Received non-JSON-RPC payload from HTTP server'));
      }
    }
  }
}
