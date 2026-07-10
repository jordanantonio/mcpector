import type {
  ConnectionProfile,
  DiscoveredServer,
  DoctorReport,
  GetPromptResponse,
  JsonDiffEntry,
  McpPrompt,
  McpResource,
  McpTool,
  ReadResourceResponse,
  SessionStatus,
  StderrEntry,
  ToolCallHistoryEntry,
  TrafficEntry,
  TrafficStats,
} from '../types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error ?? `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getStatus: () => requestJson<SessionStatus>('/api/status'),

  connect: (payload: Record<string, unknown>) =>
    requestJson<SessionStatus>('/api/connect', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  disconnect: () =>
    requestJson<SessionStatus>('/api/disconnect', { method: 'POST' }),

  ping: () => requestJson<{ latencyMs: number }>('/api/ping', { method: 'POST' }),

  listTools: () => requestJson<{ tools: McpTool[] }>('/api/tools'),

  callTool: (name: string, args: Record<string, unknown>) =>
    requestJson<ToolCallHistoryEntry>('/api/tools/call', {
      method: 'POST',
      body: JSON.stringify({ name, arguments: args }),
    }),

  getHistory: () => requestJson<{ history: ToolCallHistoryEntry[] }>('/api/history'),

  clearHistory: () => requestJson<{ ok: boolean }>('/api/history', { method: 'DELETE' }),

  listResources: () => requestJson<{ resources: McpResource[] }>('/api/resources'),

  readResource: (uri: string) =>
    requestJson<ReadResourceResponse>('/api/resources/read', {
      method: 'POST',
      body: JSON.stringify({ uri }),
    }),

  listPrompts: () => requestJson<{ prompts: McpPrompt[] }>('/api/prompts'),

  getPrompt: (name: string, args?: Record<string, string>) =>
    requestJson<GetPromptResponse>('/api/prompts/get', {
      method: 'POST',
      body: JSON.stringify({ name, arguments: args }),
    }),

  getTraffic: () =>
    requestJson<{ entries: TrafficEntry[]; stats: TrafficStats }>('/api/traffic'),

  clearTraffic: () => requestJson<{ ok: boolean }>('/api/traffic', { method: 'DELETE' }),

  diffPayloads: (left: unknown, right: unknown) =>
    requestJson<{ diffs: JsonDiffEntry[] }>('/api/traffic/diff', {
      method: 'POST',
      body: JSON.stringify({ left, right }),
    }),

  getStderr: () => requestJson<{ entries: StderrEntry[] }>('/api/stderr'),

  clearStderr: () => requestJson<{ ok: boolean }>('/api/stderr', { method: 'DELETE' }),

  runDoctor: () => requestJson<DoctorReport>('/api/doctor', { method: 'POST' }),

  getProfiles: () => requestJson<{ profiles: ConnectionProfile[] }>('/api/profiles'),

  saveProfile: (profile: Omit<ConnectionProfile, 'createdAt'>) =>
    requestJson<ConnectionProfile>('/api/profiles', {
      method: 'POST',
      body: JSON.stringify(profile),
    }),

  deleteProfile: (name: string) =>
    requestJson<{ deleted: boolean }>(`/api/profiles/${encodeURIComponent(name)}`, {
      method: 'DELETE',
    }),

  discoverServers: () => requestJson<{ servers: DiscoveredServer[] }>('/api/discover'),
};
