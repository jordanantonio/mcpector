import { EventEmitter } from 'node:events';
import {
  isJsonRpcErrorResponse,
  isJsonRpcNotification,
  isJsonRpcRequest,
  type JsonRpcId,
  type JsonRpcMessage,
} from '../protocol/jsonrpc.js';
import { estimateTokens } from '../protocol/tokens.js';

export type TrafficDirection = 'out' | 'in';

export type TrafficMessageKind = 'request' | 'notification' | 'response' | 'error';

export interface TrafficEntry {
  seq: number;
  timestamp: string;
  direction: TrafficDirection;
  kind: TrafficMessageKind;
  id?: JsonRpcId | null;
  method?: string;
  sizeBytes: number;
  estimatedTokens: number;
  latencyMs?: number;
  isError: boolean;
  errorCode?: number;
  errorMessage?: string;
  payload: JsonRpcMessage;
}

export interface TrafficStats {
  totalFrames: number;
  outboundFrames: number;
  inboundFrames: number;
  errorCount: number;
  totalBytes: number;
  avgLatencyMs: number;
  maxLatencyMs: number;
}

export interface TrafficFilter {
  direction?: TrafficDirection;
  method?: string;
  errorsOnly?: boolean;
  search?: string;
}

export class TrafficRecorder {
  private seq = 0;
  private readonly maxEntries: number;
  private readonly entries: TrafficEntry[] = [];
  private readonly emitter = new EventEmitter();

  constructor(maxEntries = 2000) {
    this.maxEntries = maxEntries;
  }

  record(
    direction: TrafficDirection,
    message: JsonRpcMessage,
    meta: { method?: string; latencyMs?: number; raw?: string } = {},
  ): TrafficEntry {
    const raw = meta.raw ?? JSON.stringify(message);
    const sizeBytes = Buffer.byteLength(raw, 'utf8');
    const estimatedTokens = estimateTokens(raw);

    let kind: TrafficMessageKind;
    let id: JsonRpcId | null | undefined;
    let method: string | undefined = meta.method;
    let isError = false;
    let errorCode: number | undefined;
    let errorMessage: string | undefined;

    if (isJsonRpcRequest(message)) {
      kind = 'request';
      id = message.id;
      method = message.method;
    } else if (isJsonRpcNotification(message)) {
      kind = 'notification';
      method = message.method;
    } else if (isJsonRpcErrorResponse(message)) {
      kind = 'error';
      id = message.id;
      isError = true;
      errorCode = message.error.code;
      errorMessage = message.error.message;
    } else {
      kind = 'response';
      id = message.id;
      // Check if tool call returned isError: true in result
      if (
        typeof message.result === 'object' &&
        message.result !== null &&
        (message.result as Record<string, unknown>).isError === true
      ) {
        isError = true;
      }
    }

    const entry: TrafficEntry = {
      seq: ++this.seq,
      timestamp: new Date().toISOString(),
      direction,
      kind,
      id,
      method,
      sizeBytes,
      estimatedTokens,
      latencyMs: meta.latencyMs,
      isError,
      errorCode,
      errorMessage,
      payload: message,
    };

    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.shift();
    }

    this.emitter.emit('entry', entry);
    return entry;
  }

  list(filter?: TrafficFilter): TrafficEntry[] {
    if (!filter) return [...this.entries];

    const searchLower = filter.search?.trim().toLowerCase();
    const methodLower = filter.method?.trim().toLowerCase();

    return this.entries.filter((entry) => {
      if (filter.direction && entry.direction !== filter.direction) return false;
      if (filter.errorsOnly && !entry.isError) return false;
      if (methodLower && !(entry.method ?? '').toLowerCase().includes(methodLower)) {
        return false;
      }
      if (searchLower) {
        const haystack = `${entry.method ?? ''} ${entry.errorMessage ?? ''} ${JSON.stringify(entry.payload)}`.toLowerCase();
        if (!haystack.includes(searchLower)) return false;
      }
      return true;
    });
  }

  getBySeq(seq: number): TrafficEntry | undefined {
    return this.entries.find((e) => e.seq === seq);
  }

  getStats(): TrafficStats {
    let outboundFrames = 0;
    let inboundFrames = 0;
    let errorCount = 0;
    let totalBytes = 0;
    let latencySum = 0;
    let latencyCount = 0;
    let maxLatencyMs = 0;

    for (const entry of this.entries) {
      if (entry.direction === 'out') outboundFrames++;
      else inboundFrames++;
      if (entry.isError) errorCount++;
      totalBytes += entry.sizeBytes;
      if (entry.latencyMs !== undefined) {
        latencySum += entry.latencyMs;
        latencyCount++;
        if (entry.latencyMs > maxLatencyMs) maxLatencyMs = entry.latencyMs;
      }
    }

    return {
      totalFrames: this.entries.length,
      outboundFrames,
      inboundFrames,
      errorCount,
      totalBytes,
      avgLatencyMs: latencyCount > 0 ? Math.round((latencySum / latencyCount) * 100) / 100 : 0,
      maxLatencyMs,
    };
  }

  clear(): void {
    this.entries.length = 0;
    this.emitter.emit('clear');
  }

  onEntry(listener: (entry: TrafficEntry) => void): () => void {
    this.emitter.on('entry', listener);
    return () => this.emitter.off('entry', listener);
  }

  onClear(listener: () => void): () => void {
    this.emitter.on('clear', listener);
    return () => this.emitter.off('clear', listener);
  }
}
