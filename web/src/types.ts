export interface JsonSchema {
  type?: string | string[];
  description?: string;
  title?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  enum?: unknown[];
  default?: unknown;
  minimum?: number;
  maximum?: number;
  [key: string]: unknown;
}

export interface ServerCapabilities {
  tools?: { listChanged?: boolean };
  resources?: { subscribe?: boolean; listChanged?: boolean };
  prompts?: { listChanged?: boolean };
  logging?: Record<string, unknown>;
  completions?: Record<string, unknown>;
  experimental?: Record<string, unknown>;
}

export interface InitializeResult {
  protocolVersion: string;
  capabilities: ServerCapabilities;
  serverInfo: {
    name: string;
    version: string;
  };
  instructions?: string;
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

export interface SessionStatus {
  connected: boolean;
  mode?: 'demo' | 'stdio' | 'http';
  target?: string;
  initializeResult?: InitializeResult;
  handshakeLatencyMs?: number;
  stats: TrafficStats;
  stderrCount: number;
}

export interface McpTool {
  name: string;
  description?: string;
  inputSchema: JsonSchema;
  annotations?: {
    title?: string;
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
  };
}

export interface ContentBlock {
  type: 'text' | 'image' | 'resource';
  text?: string;
  data?: string;
  mimeType?: string;
  resource?: {
    uri: string;
    mimeType?: string;
    text?: string;
    blob?: string;
  };
}

export interface ToolCallResult {
  content: ContentBlock[];
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
}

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

export interface McpResource {
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
}

export interface ReadResourceResponse {
  result: {
    contents: Array<{
      uri: string;
      mimeType?: string;
      text?: string;
      blob?: string;
    }>;
  };
  latencyMs: number;
}

export interface McpPrompt {
  name: string;
  description?: string;
  arguments?: Array<{
    name: string;
    description?: string;
    required?: boolean;
  }>;
}

export interface GetPromptResponse {
  result: {
    description?: string;
    messages: Array<{
      role: 'user' | 'assistant';
      content: ContentBlock;
    }>;
  };
  latencyMs: number;
}

export interface TrafficEntry {
  seq: number;
  timestamp: string;
  direction: 'out' | 'in';
  kind: 'request' | 'notification' | 'response' | 'error';
  id?: string | number | null;
  method?: string;
  sizeBytes: number;
  estimatedTokens: number;
  latencyMs?: number;
  isError: boolean;
  errorCode?: number;
  errorMessage?: string;
  payload: Record<string, unknown>;
}

export interface StderrEntry {
  timestamp: string;
  line: string;
}

export interface JsonDiffEntry {
  path: string;
  kind: 'added' | 'removed' | 'changed';
  before?: unknown;
  after?: unknown;
}

export interface DoctorCheck {
  id: string;
  title: string;
  status: 'pass' | 'warn' | 'fail';
  summary: string;
  durationMs: number;
  details?: string[];
}

export interface DoctorReport {
  target: string;
  serverInfo?: { name: string; version: string };
  protocolVersion?: string;
  timestamp: string;
  passed: number;
  warnings: number;
  failed: number;
  overall: 'pass' | 'warn' | 'fail';
  checks: DoctorCheck[];
}

export interface ConnectionProfile {
  name: string;
  transport: 'stdio' | 'http';
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  createdAt?: string;
}

export interface DiscoveredServer {
  name: string;
  source: string;
  sourcePath: string;
  transport: 'stdio' | 'http';
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
}
