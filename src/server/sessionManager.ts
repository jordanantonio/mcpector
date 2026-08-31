import { McpClient } from '../protocol/client.js';
import { measurePayload } from '../protocol/tokens.js';
import type {
  GetPromptResult,
  InitializeResult,
  McpPrompt,
  McpResource,
  McpTool,
  ReadResourceResult,
  ToolCallResult,
} from '../protocol/types.js';
import { StdioTransport } from '../transports/stdioTransport.js';
import { HttpTransport } from '../transports/httpTransport.js';
import type { McpTransport, StderrEntry } from '../transports/types.js';
import { TrafficRecorder, type TrafficEntry, type TrafficFilter } from '../traffic/trafficLog.js';
import { getDemoServerCommand } from '../demo/index.js';
import { runDoctor } from '../doctor/runner.js';
import type { DoctorReport } from '../doctor/types.js';
import type { SseHub } from './sseHub.js';

export type ConnectRequest =
  | { mode: 'demo' }
  | {
      mode: 'stdio';
      command: string;
      args?: string[];
      env?: Record<string, string>;
      cwd?: string;
    }
  | {
      mode: 'http';
      url: string;
      headers?: Record<string, string>;
      authToken?: string;
    };

export interface ToolCallHistoryEntry {
  id: string;
  timestamp: string;
  toolName: string;
  arguments: Record<string, unknown>;
  latencyMs: number;
  bytes: number;
  estimatedTokens: number;
  isError: boolean;
  result?: ToolCallResult;
  error?: string;
}

export interface SessionStatus {
  connected: boolean;
  mode?: 'demo' | 'stdio' | 'http';
  target?: string;
  initializeResult?: InitializeResult;
  handshakeLatencyMs?: number;
  stats: ReturnType<TrafficRecorder['getStats']>;
  stderrCount: number;
}

export class SessionManager {
  private client?: McpClient;
  private mode?: 'demo' | 'stdio' | 'http';
  private target?: string;
  private readonly traffic = new TrafficRecorder(3000);
  private readonly stderrLogs: StderrEntry[] = [];
  private readonly callHistory: ToolCallHistoryEntry[] = [];
  private readonly hub: SseHub;
  private historyCounter = 0;

  constructor(hub: SseHub, private readonly defaultTimeoutMs?: number) {
    this.hub = hub;
    this.traffic.onEntry((entry) => {
      this.hub.broadcast('traffic', entry);
    });
    this.traffic.onClear(() => {
      this.hub.broadcast('traffic_clear', {});
    });
  }

  getStatus(): SessionStatus {
    return {
      connected: Boolean(this.client?.isConnected),
      mode: this.mode,
      target: this.target,
      initializeResult: this.client?.initializeResult,
      handshakeLatencyMs: this.client?.handshakeLatencyMs,
      stats: this.traffic.getStats(),
      stderrCount: this.stderrLogs.length,
    };
  }

  async connect(req: ConnectRequest): Promise<SessionStatus> {
    await this.disconnect();
    this.clearCallHistory();
    this.traffic.clear();
    this.stderrLogs.length = 0;
    this.hub.broadcast('stderr_clear', {});

    let transport: McpTransport;
    if (req.mode === 'demo') {
      const { command, args } = getDemoServerCommand();
      transport = new StdioTransport({ command, args });
      this.mode = 'demo';
      this.target = 'Built-in Demo Server';
    } else if (req.mode === 'stdio') {
      transport = new StdioTransport({
        command: req.command,
        args: req.args ?? [],
        env: req.env,
        cwd: req.cwd,
      });
      this.mode = 'stdio';
      this.target = [req.command, ...(req.args ?? [])].join(' ');
    } else {
      transport = new HttpTransport({
        url: req.url,
        headers: req.headers,
        authToken: req.authToken,
      });
      this.mode = 'http';
      this.target = req.url;
    }

    const client = new McpClient({
      transport,
      traffic: this.traffic,
      defaultTimeoutMs: this.defaultTimeoutMs,
    });

    client.on('stderr', (entry) => {
      this.stderrLogs.push(entry);
      if (this.stderrLogs.length > 2000) this.stderrLogs.shift();
      this.hub.broadcast('stderr', entry);
    });

    client.on('notification', (notif) => {
      this.hub.broadcast('notification', notif);
    });

    client.on('error', (err) => {
      this.hub.broadcast('session_error', { message: err.message });
    });

    client.on('close', (info) => {
      this.hub.broadcast('status', this.getStatus());
      this.hub.broadcast('session_closed', info);
    });

    this.client = client;
    try {
      await client.connect();
    } catch (err) {
      await this.disconnect();
      throw err;
    }

    const status = this.getStatus();
    this.hub.broadcast('status', status);
    return status;
  }

  async disconnect(): Promise<void> {
    if (this.client) {
      const prev = this.client;
      this.client = undefined;
      try {
        await prev.close();
      } catch {
        // ignore close errors
      }
    }
    this.mode = undefined;
    this.target = undefined;
    this.hub.broadcast('status', this.getStatus());
  }

  async ping(): Promise<{ latencyMs: number }> {
    const client = this.requireClient();
    const { latencyMs } = await client.ping();
    return { latencyMs };
  }

  async listTools(): Promise<McpTool[]> {
    const client = this.requireClient();
    if (!client.serverCapabilities?.tools) return [];
    return client.listAllTools();
  }

  async callTool(
    toolName: string,
    args: Record<string, unknown>,
  ): Promise<ToolCallHistoryEntry> {
    const client = this.requireClient();
    const id = `call-${++this.historyCounter}`;
    const timestamp = new Date().toISOString();

    try {
      const { result, latencyMs } = await client.callTool(toolName, args);
      const metrics = measurePayload(result);
      const entry: ToolCallHistoryEntry = {
        id,
        timestamp,
        toolName,
        arguments: args,
        latencyMs,
        bytes: metrics.bytes,
        estimatedTokens: metrics.estimatedTokens,
        isError: Boolean(result.isError),
        result,
      };
      if (client === this.client) this.recordHistory(entry);
      return entry;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const entry: ToolCallHistoryEntry = {
        id,
        timestamp,
        toolName,
        arguments: args,
        latencyMs: 0,
        bytes: Buffer.byteLength(message, 'utf8'),
        estimatedTokens: measurePayload(message).estimatedTokens,
        isError: true,
        error: message,
      };
      if (client === this.client) this.recordHistory(entry);
      return entry;
    }
  }

  async listResources(): Promise<McpResource[]> {
    const client = this.requireClient();
    if (!client.serverCapabilities?.resources) return [];
    return client.listAllResources();
  }

  async readResource(uri: string): Promise<{ result: ReadResourceResult; latencyMs: number }> {
    const client = this.requireClient();
    return client.readResource(uri);
  }

  async listPrompts(): Promise<McpPrompt[]> {
    const client = this.requireClient();
    if (!client.serverCapabilities?.prompts) return [];
    return client.listAllPrompts();
  }

  async getPrompt(
    name: string,
    args?: Record<string, string>,
  ): Promise<{ result: GetPromptResult; latencyMs: number }> {
    const client = this.requireClient();
    return client.getPrompt(name, args);
  }

  async runDoctor(): Promise<DoctorReport> {
    const client = this.requireClient();
    return runDoctor(client, {
      target: this.target,
      stderrLines: this.stderrLogs.map((l) => l.line),
    });
  }

  getTraffic(filter?: TrafficFilter): TrafficEntry[] {
    return this.traffic.list(filter);
  }

  getTrafficStats() {
    return this.traffic.getStats();
  }

  clearTraffic(): void {
    this.traffic.clear();
  }

  getStderr(): StderrEntry[] {
    return [...this.stderrLogs];
  }

  clearStderr(): void {
    this.stderrLogs.length = 0;
    this.hub.broadcast('stderr_clear', {});
  }

  getCallHistory(): ToolCallHistoryEntry[] {
    return [...this.callHistory];
  }

  clearCallHistory(): void {
    this.callHistory.length = 0;
    this.hub.broadcast('history_clear', {});
  }

  private recordHistory(entry: ToolCallHistoryEntry): void {
    this.callHistory.unshift(entry);
    this.hub.broadcast('history', entry);
    if (this.callHistory.length > 200) this.callHistory.pop();
  }

  private requireClient(): McpClient {
    if (!this.client || !this.client.isConnected) {
      throw new Error('No active MCP server connection');
    }
    return this.client;
  }
}
