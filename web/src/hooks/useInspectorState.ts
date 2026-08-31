import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import type {
  ConnectionProfile,
  DiscoveredServer,
  McpPrompt,
  McpResource,
  McpTool,
  SessionStatus,
  StderrEntry,
  ToolCallHistoryEntry,
  TrafficEntry,
} from '../types';

export function useInspectorState() {
  const [status, setStatus] = useState<SessionStatus | null>(null);
  const [tools, setTools] = useState<McpTool[]>([]);
  const [resources, setResources] = useState<McpResource[]>([]);
  const [prompts, setPrompts] = useState<McpPrompt[]>([]);
  const [traffic, setTraffic] = useState<TrafficEntry[]>([]);
  const [stderr, setStderr] = useState<StderrEntry[]>([]);
  const [history, setHistory] = useState<ToolCallHistoryEntry[]>([]);
  const [profiles, setProfiles] = useState<ConnectionProfile[]>([]);
  const [discovered, setDiscovered] = useState<DiscoveredServer[]>([]);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const revision = useRef(0);
  const localConnect = useRef(false);

  const refreshCapabilities = useCallback(async (currentStatus: SessionStatus) => {
    const request = ++revision.current;
    if (!currentStatus.connected) {
      setTools([]);
      setResources([]);
      setPrompts([]);
      return;
    }

    const reportError = (err: Error) => {
      if (request === revision.current) setError(err.message);
    };
    const [toolsRes, resourcesRes, promptsRes] = await Promise.all([
      api.listTools().catch(err => { reportError(err); return { tools: [] }; }),
      api.listResources().catch(err => { reportError(err); return { resources: [] }; }),
      api.listPrompts().catch(err => { reportError(err); return { prompts: [] }; }),
    ]);

    if (request !== revision.current) return;
    setTools(toolsRes.tools);
    setResources(resourcesRes.resources);
    setPrompts(promptsRes.prompts);
  }, []);

  const refreshAll = useCallback(async () => {
    const request = ++revision.current;
    setError(null);
    try {
      const [st, tr, se, hi, pr, di] = await Promise.all([
        api.getStatus(),
        api.getTraffic(),
        api.getStderr(),
        api.getHistory(),
        api.getProfiles(),
        api.discoverServers(),
      ]);
      if (request !== revision.current) return;
      setStatus(st);
      setTraffic(tr.entries);
      setStderr(se.entries);
      setHistory(hi.history);
      setProfiles(pr.profiles);
      setDiscovered(di.servers);
      await refreshCapabilities(st);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [refreshCapabilities]);

  useEffect(() => {
    const source = new EventSource('/api/events');
    // Rebuild the snapshot after a stream interruption as events are not replayed.
    source.onopen = () => {
      if (!localConnect.current) void refreshAll();
    };
    source.onerror = () => setError('Lost contact with the inspector. Retrying…');

    source.addEventListener('history_clear', () => setHistory([]));
    source.addEventListener('history', (evt) => {
      const entry = JSON.parse(evt.data) as ToolCallHistoryEntry;
      setHistory(prev => [entry, ...prev.filter(item => item.id !== entry.id)].slice(0, 200));
    });

    source.addEventListener('traffic', (evt) => {
      const entry = JSON.parse((evt as MessageEvent).data) as TrafficEntry;
      setTraffic((prev) => [...prev.slice(-2999), entry]);
    });

    source.addEventListener('traffic_clear', () => {
      setTraffic([]);
    });

    source.addEventListener('stderr', (evt) => {
      const entry = JSON.parse((evt as MessageEvent).data) as StderrEntry;
      setStderr((prev) => [...prev.slice(-1999), entry]);
    });

    source.addEventListener('stderr_clear', () => {
      setStderr([]);
    });

    source.addEventListener('session_error', evt => setError(JSON.parse(evt.data).message));

    source.addEventListener('status', (evt) => {
      const next = JSON.parse((evt as MessageEvent).data) as SessionStatus;
      setStatus(next);
      if (!localConnect.current || !next.connected) void refreshCapabilities(next);
    });

    return () => {
      revision.current++;
      source.close();
    };
  }, [refreshAll, refreshCapabilities]);

  const connect = useCallback(
    async (payload: Record<string, unknown>) => {
      localConnect.current = true;
      revision.current++;
      setConnecting(true);
      setError(null);
      try {
        const nextStatus = await api.connect(payload);
        setStatus(nextStatus);
        await refreshCapabilities(nextStatus);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        localConnect.current = false;
        setConnecting(false);
      }
    },
    [refreshCapabilities],
  );

  const disconnect = useCallback(async () => {
    setError(null);
    const nextStatus = await api.disconnect();
    setStatus(nextStatus);
    setTools([]);
    setResources([]);
    setPrompts([]);
  }, []);

  const callTool = useCallback(async (name: string, args: Record<string, unknown>) => {
    return api.callTool(name, args);
  }, []);

  const clearTraffic = useCallback(async () => {
    await api.clearTraffic();
    setTraffic([]);
  }, []);

  const clearStderr = useCallback(async () => {
    await api.clearStderr();
    setStderr([]);
  }, []);

  const clearHistory = useCallback(async () => {
    await api.clearHistory();
    setHistory([]);
  }, []);

  const refreshProfiles = useCallback(async () => {
    const [pr, di] = await Promise.all([api.getProfiles(), api.discoverServers()]);
    setProfiles(pr.profiles);
    setDiscovered(di.servers);
  }, []);

  return {
    status,
    tools,
    resources,
    prompts,
    traffic,
    stderr,
    history,
    profiles,
    discovered,
    connecting,
    error,
    setError,
    connect,
    disconnect,
    callTool,
    clearTraffic,
    clearStderr,
    clearHistory,
    refreshAll,
    refreshProfiles,
  };
}

export type InspectorState = ReturnType<typeof useInspectorState>;
