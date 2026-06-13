import { EventEmitter } from 'node:events';
import type { JsonRpcMessage } from '../protocol/jsonrpc.js';
import type { McpTransport, TransportEvents } from './types.js';

export class MemoryTransport implements McpTransport {
  public readonly kind = 'memory' as const;
  public readonly label: string;
  private open = false;
  private peer?: MemoryTransport;
  private readonly emitter = new EventEmitter();

  constructor(label = 'memory') {
    this.label = label;
  }

  static createPair(clientLabel = 'memory-client', serverLabel = 'memory-server'): [MemoryTransport, MemoryTransport] {
    const a = new MemoryTransport(clientLabel);
    const b = new MemoryTransport(serverLabel);
    a.peer = b;
    b.peer = a;
    return [a, b];
  }

  get isOpen(): boolean {
    return this.open;
  }

  async start(): Promise<void> {
    this.open = true;
  }

  async send(message: JsonRpcMessage): Promise<void> {
    if (!this.open) {
      throw new Error(`MemoryTransport "${this.label}" is not open`);
    }
    const raw = JSON.stringify(message);
    const cloned = JSON.parse(raw) as JsonRpcMessage;
    const target = this.peer;
    if (target && target.open) {
      queueMicrotask(() => {
        if (target.open) {
          target.emitter.emit('message', cloned, raw);
        }
      });
    }
  }

  emitStderr(line: string): void {
    this.emitter.emit('stderr', {
      timestamp: new Date().toISOString(),
      line,
    });
  }

  async close(): Promise<void> {
    if (!this.open) return;
    this.open = false;
    this.emitter.emit('close', { reason: 'closed' });
    if (this.peer && this.peer.open) {
      this.peer.open = false;
      this.peer.emitter.emit('close', { reason: 'peer closed' });
    }
  }

  on<K extends keyof TransportEvents>(event: K, listener: TransportEvents[K]): () => void {
    this.emitter.on(event, listener);
    return () => {
      this.emitter.off(event, listener);
    };
  }
}
