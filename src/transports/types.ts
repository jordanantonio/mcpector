import type { JsonRpcMessage } from '../protocol/jsonrpc.js';

export type TransportKind = 'stdio' | 'http' | 'memory';

export interface StderrEntry {
  timestamp: string;
  line: string;
}

export interface TransportEvents {
  message: (message: JsonRpcMessage, raw: string) => void;
  stderr: (entry: StderrEntry) => void;
  error: (error: Error) => void;
  close: (info: { code?: number | null; signal?: string | null; reason?: string }) => void;
}

export interface McpTransport {
  readonly kind: TransportKind;
  readonly label: string;
  readonly isOpen: boolean;

  start(): Promise<void>;
  send(message: JsonRpcMessage): Promise<void>;
  close(): Promise<void>;

  on<K extends keyof TransportEvents>(event: K, listener: TransportEvents[K]): () => void;
}
