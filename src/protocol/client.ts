import { EventEmitter } from 'node:events';
import {
  createNotification,
  createRequest,
  isJsonRpcNotification,
  isJsonRpcRequest,
  isJsonRpcResponse,
  type JsonRpcId,
  type JsonRpcMessage,
  type JsonRpcNotification,
} from './jsonrpc.js';
import { RequestCorrelator } from './correlator.js';
import {
  MCP_PROTOCOL_VERSION,
  type ClientCapabilities,
  type GetPromptResult,
  type ImplementationInfo,
  type InitializeResult,
  type ListPromptsResult,
  type ListResourcesResult,
  type ListToolsResult,
  type McpPrompt,
  type McpResource,
  type McpTool,
  type ReadResourceResult,
  type ToolCallResult,
} from './types.js';
import type { McpTransport, StderrEntry } from '../transports/types.js';
import { TrafficRecorder } from '../traffic/trafficLog.js';

export interface McpClientOptions {
  transport: McpTransport;
  clientInfo?: ImplementationInfo;
  capabilities?: ClientCapabilities;
  protocolVersion?: string;
  defaultTimeoutMs?: number;
  traffic?: TrafficRecorder;
}

export interface RequestOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface TimedResponse<T> {
  result: T;
  latencyMs: number;
}

export interface McpClientEvents {
  notification: (notification: JsonRpcNotification) => void;
  stderr: (entry: StderrEntry) => void;
  error: (error: Error) => void;
  close: (info: { code?: number | null; signal?: string | null; reason?: string }) => void;
}

export class McpClient {
  public readonly transport: McpTransport;
  public readonly traffic: TrafficRecorder;

  private readonly clientInfo: ImplementationInfo;
  private readonly capabilities: ClientCapabilities;
  private readonly protocolVersion: string;
  private readonly correlator: RequestCorrelator;
  private readonly emitter = new EventEmitter();
  private readonly unsubscribers: Array<() => void> = [];

  private initResult?: InitializeResult;
  private handshakeMs?: number;
  private connected = false;

  constructor(options: McpClientOptions) {
    this.transport = options.transport;
    this.traffic = options.traffic ?? new TrafficRecorder();
    this.clientInfo = options.clientInfo ?? { name: 'mcpector', version: '1.1.0' };
    this.capabilities = options.capabilities ?? {};
    this.protocolVersion = options.protocolVersion ?? MCP_PROTOCOL_VERSION;

    this.correlator = new RequestCorrelator({
      defaultTimeoutMs: options.defaultTimeoutMs ?? 30_000,
      onTimeout: (id, method, timeoutMs) => {
        this.sendCancelNotification(id, `Timed out after ${timeoutMs}ms (${method})`);
      },
      onCancel: (id, _method, reason) => {
        this.sendCancelNotification(id, reason ?? 'Cancelled by client');
      },
    });
  }

  get isConnected(): boolean {
    return this.connected && this.transport.isOpen;
  }

  get serverInfo(): ImplementationInfo | undefined {
    return this.initResult?.serverInfo;
  }

  get serverCapabilities() {
    return this.initResult?.capabilities;
  }

  get initializeResult(): InitializeResult | undefined {
    return this.initResult;
  }

  get handshakeLatencyMs(): number | undefined {
    return this.handshakeMs;
  }

  async connect(options?: RequestOptions): Promise<InitializeResult> {
    if (this.connected && this.initResult) {
      return this.initResult;
    }

    this.bindTransport();
    await this.transport.start();

    const { result, latencyMs } = await this.request<InitializeResult>(
      'initialize',
      {
        protocolVersion: this.protocolVersion,
        capabilities: this.capabilities,
        clientInfo: this.clientInfo,
      },
      options,
    );

    this.initResult = result;
    this.handshakeMs = latencyMs;
    this.connected = true;

    await this.notify('notifications/initialized');
    return result;
  }

  async ping(options?: RequestOptions): Promise<TimedResponse<Record<string, unknown>>> {
    return this.request<Record<string, unknown>>('ping', {}, options);
  }

  async listTools(cursor?: string, options?: RequestOptions): Promise<TimedResponse<ListToolsResult>> {
    const params = cursor ? { cursor } : {};
    return this.request<ListToolsResult>('tools/list', params, options);
  }

  async listAllTools(options?: RequestOptions): Promise<McpTool[]> {
    const all: McpTool[] = [];
    let cursor: string | undefined;
    const seenCursors = new Set<string>();

    do {
      const { result } = await this.listTools(cursor, options);
      all.push(...(result.tools ?? []));
      cursor = result.nextCursor;
      if (cursor) {
        if (seenCursors.has(cursor)) break;
        seenCursors.add(cursor);
      }
    } while (cursor);

    return all;
  }

  async callTool(
    name: string,
    args: Record<string, unknown> = {},
    options?: RequestOptions,
  ): Promise<TimedResponse<ToolCallResult>> {
    return this.request<ToolCallResult>(
      'tools/call',
      {
        name,
        arguments: args,
      },
      options,
    );
  }

  async listResources(
    cursor?: string,
    options?: RequestOptions,
  ): Promise<TimedResponse<ListResourcesResult>> {
    const params = cursor ? { cursor } : {};
    return this.request<ListResourcesResult>('resources/list', params, options);
  }

  async listAllResources(options?: RequestOptions): Promise<McpResource[]> {
    const all: McpResource[] = [];
    let cursor: string | undefined;
    const seenCursors = new Set<string>();

    do {
      const { result } = await this.listResources(cursor, options);
      all.push(...(result.resources ?? []));
      cursor = result.nextCursor;
      if (cursor) {
        if (seenCursors.has(cursor)) break;
        seenCursors.add(cursor);
      }
    } while (cursor);

    return all;
  }

  async readResource(
    uri: string,
    options?: RequestOptions,
  ): Promise<TimedResponse<ReadResourceResult>> {
    return this.request<ReadResourceResult>('resources/read', { uri }, options);
  }

  async listPrompts(
    cursor?: string,
    options?: RequestOptions,
  ): Promise<TimedResponse<ListPromptsResult>> {
    const params = cursor ? { cursor } : {};
    return this.request<ListPromptsResult>('prompts/list', params, options);
  }

  async listAllPrompts(options?: RequestOptions): Promise<McpPrompt[]> {
    const all: McpPrompt[] = [];
    let cursor: string | undefined;
    const seenCursors = new Set<string>();

    do {
      const { result } = await this.listPrompts(cursor, options);
      all.push(...(result.prompts ?? []));
      cursor = result.nextCursor;
      if (cursor) {
        if (seenCursors.has(cursor)) break;
        seenCursors.add(cursor);
      }
    } while (cursor);

    return all;
  }

  async getPrompt(
    name: string,
    args?: Record<string, string>,
    options?: RequestOptions,
  ): Promise<TimedResponse<GetPromptResult>> {
    const params: Record<string, unknown> = { name };
    if (args && Object.keys(args).length > 0) {
      params.arguments = args;
    }
    return this.request<GetPromptResult>('prompts/get', params, options);
  }

  async request<T = unknown>(
    method: string,
    params?: Record<string, unknown>,
    options?: RequestOptions,
  ): Promise<TimedResponse<T>> {
    const id = this.correlator.allocateId();
    const req = createRequest(id, method, params);
    const pending = this.correlator.track<T>(id, method, options?.timeoutMs, options?.signal);

    this.traffic.record('out', req, { method });
    // A stream can stay open after the reply, or longer than the request timeout.
    void this.transport.send(req).catch(err => this.correlator.reject(id, err));

    return pending;
  }

  async notify(method: string, params?: Record<string, unknown>): Promise<void> {
    const notif = createNotification(method, params);
    this.traffic.record('out', notif, { method });
    await this.transport.send(notif);
  }

  async close(): Promise<void> {
    this.connected = false;
    this.correlator.rejectAll(new Error('MCP client closed'));
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers.length = 0;
    await this.transport.close();
  }

  on<K extends keyof McpClientEvents>(event: K, listener: McpClientEvents[K]): () => void {
    this.emitter.on(event, listener);
    return () => this.emitter.off(event, listener);
  }

  private bindTransport(): void {
    if (this.unsubscribers.length > 0) return;

    this.unsubscribers.push(
      this.transport.on('message', (message: JsonRpcMessage, raw: string) => {
        if (isJsonRpcResponse(message)) {
          const { latencyMs, method } = this.correlator.resolveResponse(message);
          this.traffic.record('in', message, { method, latencyMs, raw });
        } else if (isJsonRpcRequest(message)) {
          this.traffic.record('in', message, { method: message.method, raw });
        } else if (isJsonRpcNotification(message)) {
          this.traffic.record('in', message, { method: message.method, raw });
          this.emitter.emit('notification', message);
        }
      }),
    );

    this.unsubscribers.push(
      this.transport.on('stderr', (entry) => {
        this.emitter.emit('stderr', entry);
      }),
    );

    this.unsubscribers.push(
      this.transport.on('error', (err) => {
        this.emitter.emit('error', err);
      }),
    );

    this.unsubscribers.push(
      this.transport.on('close', (info) => {
        this.connected = false;
        this.correlator.rejectAll(
          new Error(info.reason ?? 'MCP transport closed unexpectedly'),
        );
        this.emitter.emit('close', info);
      }),
    );
  }

  private sendCancelNotification(requestId: JsonRpcId, reason: string): void {
    if (!this.transport.isOpen) return;
    const notif = createNotification('notifications/cancelled', {
      requestId,
      reason,
    });
    this.traffic.record('out', notif, { method: 'notifications/cancelled' });
    void this.transport.send(notif).catch(() => {
      // ignore send errors during cancel
    });
  }
}
