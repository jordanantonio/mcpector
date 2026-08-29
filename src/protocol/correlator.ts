import {
  JSON_RPC_ERROR_CODES,
  JsonRpcError,
  isJsonRpcErrorResponse,
  type JsonRpcId,
  type JsonRpcResponse,
} from './jsonrpc.js';

export interface CorrelatedResult<T = unknown> {
  result: T;
  latencyMs: number;
}

interface PendingEntry {
  id: JsonRpcId;
  method: string;
  startedAt: number;
  timer?: ReturnType<typeof setTimeout>;
  resolve: (value: CorrelatedResult<unknown>) => void;
  reject: (reason: unknown) => void;
}

export interface CorrelatorOptions {
  defaultTimeoutMs?: number;
  onTimeout?: (id: JsonRpcId, method: string, timeoutMs: number) => void;
  onCancel?: (id: JsonRpcId, method: string, reason?: string) => void;
}

export class RequestCorrelator {
  private nextId = 1;
  private readonly pending = new Map<JsonRpcId, PendingEntry>();
  private readonly defaultTimeoutMs: number;
  private readonly onTimeout?: (id: JsonRpcId, method: string, timeoutMs: number) => void;
  private readonly onCancel?: (id: JsonRpcId, method: string, reason?: string) => void;

  constructor(options: CorrelatorOptions = {}) {
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? 30_000;
    this.onTimeout = options.onTimeout;
    this.onCancel = options.onCancel;
  }

  allocateId(): number {
    return this.nextId++;
  }

  track<T = unknown>(
    id: JsonRpcId,
    method: string,
    timeoutMs?: number,
    signal?: AbortSignal,
  ): Promise<CorrelatedResult<T>> {
    if (this.pending.has(id)) {
      return Promise.reject(
        new JsonRpcError(
          JSON_RPC_ERROR_CODES.INTERNAL_ERROR,
          `Duplicate pending JSON-RPC request id: ${String(id)}`,
        ),
      );
    }

    const effectiveTimeout = timeoutMs ?? this.defaultTimeoutMs;

    return new Promise<CorrelatedResult<T>>((resolve, reject) => {
      const entry: PendingEntry = {
        id,
        method,
        startedAt: performance.now(),
        resolve: resolve as (value: CorrelatedResult<unknown>) => void,
        reject,
      };

      if (effectiveTimeout > 0) {
        entry.timer = setTimeout(() => {
          this.pending.delete(id);
          this.onTimeout?.(id, method, effectiveTimeout);
          reject(
            new JsonRpcError(
              JSON_RPC_ERROR_CODES.REQUEST_TIMEOUT,
              `Request "${method}" (id=${String(id)}) timed out after ${effectiveTimeout}ms`,
            ),
          );
        }, effectiveTimeout);
        entry.timer.unref?.();
      }

      if (signal) {
        if (signal.aborted) {
          if (entry.timer) clearTimeout(entry.timer);
          this.onCancel?.(id, method, 'Aborted before dispatch');
          reject(
            new JsonRpcError(
              JSON_RPC_ERROR_CODES.REQUEST_CANCELLED,
              `Request "${method}" was cancelled`,
            ),
          );
          return;
        }
        const onAbort = () => {
          this.cancel(id, 'Aborted by caller');
        };
        signal.addEventListener('abort', onAbort, { once: true });
      }

      this.pending.set(id, entry);
    });
  }

  resolveResponse(response: JsonRpcResponse): { matched: boolean; latencyMs?: number; method?: string } {
    if (response.id === null) {
      return { matched: false };
    }
    const entry = this.pending.get(response.id);
    if (!entry) {
      return { matched: false };
    }

    this.pending.delete(response.id);
    if (entry.timer) clearTimeout(entry.timer);

    const latencyMs = Math.round((performance.now() - entry.startedAt) * 100) / 100;

    if (isJsonRpcErrorResponse(response)) {
      entry.reject(
        new JsonRpcError(response.error.code, response.error.message, response.error.data),
      );
    } else {
      entry.resolve({ result: response.result, latencyMs });
    }

    return { matched: true, latencyMs, method: entry.method };
  }

  cancel(id: JsonRpcId, reason = 'Cancelled by client'): boolean {
    const entry = this.pending.get(id);
    if (!entry) return false;
    this.pending.delete(id);
    if (entry.timer) clearTimeout(entry.timer);
    this.onCancel?.(id, entry.method, reason);
    entry.reject(
      new JsonRpcError(
        JSON_RPC_ERROR_CODES.REQUEST_CANCELLED,
        `Request "${entry.method}" (id=${String(id)}) cancelled: ${reason}`,
      ),
    );
    return true;
  }

  reject(id: JsonRpcId, reason: unknown): void {
    const entry = this.pending.get(id);
    if (!entry) return;
    this.pending.delete(id);
    if (entry.timer) clearTimeout(entry.timer);
    entry.reject(reason);
  }

  rejectAll(reason: Error): void {
    for (const id of this.pending.keys()) this.reject(id, reason);
  }

  get pendingCount(): number {
    return this.pending.size;
  }

  getPendingIds(): JsonRpcId[] {
    return Array.from(this.pending.keys());
  }
}
