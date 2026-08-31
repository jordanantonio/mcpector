import { useState } from 'react';
import {
  Activity,
  Bookmark,
  Globe,
  Plug,
  Play,
  Terminal,
  Unplug,
  Zap,
} from 'lucide-react';
import { api } from '../api/client';
import type { ConnectionProfile, DiscoveredServer, SessionStatus } from '../types';
import { CapabilityBadges } from './CapabilityBadges';

interface ConnectionBarProps {
  status: SessionStatus | null;
  profiles: ConnectionProfile[];
  discovered: DiscoveredServer[];
  connecting: boolean;
  onConnect: (payload: Record<string, unknown>) => Promise<void>;
  onDisconnect: () => Promise<void>;
  onError: (message: string) => void;
  onProfilesChanged: () => Promise<void>;
}

type ModeTab = 'demo' | 'stdio' | 'http' | 'saved';

export function ConnectionBar({
  status,
  profiles,
  discovered,
  connecting,
  onConnect,
  onDisconnect,
  onError,
  onProfilesChanged,
}: ConnectionBarProps) {
  const [mode, setMode] = useState<ModeTab>('demo');
  const [command, setCommand] = useState('npx');
  const [argsText, setArgsText] = useState('-y @modelcontextprotocol/server-everything');
  const [url, setUrl] = useState('http://localhost:3001/mcp');
  const [authToken, setAuthToken] = useState('');
  const [pingMs, setPingMs] = useState<number | null>(null);

  const reportError = (err: Error) => onError(err.message);

  const parseArguments = () => {
    const input = argsText.trim();
    if (!input.startsWith('[')) return input.split(/\s+/).filter(Boolean);
    const args = JSON.parse(input);
    if (!Array.isArray(args) || !args.every(value => typeof value === 'string')) {
      throw new Error('Expected a JSON array of strings.');
    }
    return args;
  };

  const removeProfile = async (name: string) => {
    if (!window.confirm('Delete saved profile “' + name + '”?')) return;
    await api.deleteProfile(name);
    await onProfilesChanged();
  };

  const handleConnect = async () => {
    if (mode === 'demo') {
      await onConnect({ mode: 'demo' });
    } else if (mode === 'stdio') {
      await onConnect({ mode: 'stdio', command: command.trim(), args: parseArguments() });
    } else if (mode === 'http') {
      await onConnect({
        mode: 'http',
        url: url.trim(),
        authToken: authToken.trim() || undefined,
      });
    }
  };

  const handleSaveProfile = async () => {
    const name = window.prompt('Profile name:');
    if (!name?.trim()) return;
    if (mode === 'stdio') {
      await api.saveProfile({
        name: name.trim(),
        transport: 'stdio',
        command: command.trim(),
        args: parseArguments(),
      });
    } else if (mode === 'http') {
      await api.saveProfile({
        name: name.trim(),
        transport: 'http',
        url: url.trim(),
      });
    }
    await onProfilesChanged();
  };

  const handlePing = async () => {
    try {
      const res = await api.ping();
      setPingMs(res.latencyMs);
      setTimeout(() => setPingMs(null), 3000);
    } catch (err) {
      setPingMs(null);
      reportError(err as Error);
    }
  };

  return (
    <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-400">
              <Zap className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-semibold tracking-tight text-slate-100">MCPector</h1>
              <p className="text-[11px] text-slate-400">Model Context Protocol Inspector</p>
            </div>
          </div>
          <div className="h-5 w-px bg-slate-800 hidden sm:block" />
          <CapabilityBadges status={status} />
        </div>

        <div className="flex items-center gap-2">
          {status?.connected && (
            <>
              <button
                type="button"
                onClick={() => void handlePing()}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs text-slate-200 hover:border-cyan-500/50 hover:text-cyan-300 transition"
              >
                <Activity className="h-3.5 w-3.5" />
                {pingMs !== null ? `Pong ${pingMs}ms` : 'Ping'}
              </button>
              <button
                type="button"
                onClick={() => void onDisconnect().catch(reportError)}
                className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 transition"
              >
                <Unplug className="h-3.5 w-3.5" />
                Disconnect
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex flex-wrap rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs">
          {(
            [
              { id: 'demo', label: 'Demo', icon: Play },
              { id: 'stdio', label: 'Stdio', icon: Terminal },
              { id: 'http', label: 'HTTP / SSE', icon: Globe },
              { id: 'saved', label: `Configs (${profiles.length + discovered.length})`, icon: Bookmark },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition ${
                mode === id
                  ? 'bg-cyan-500/20 text-cyan-300 font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        {mode === 'demo' && (
          <div className="flex flex-1 items-center gap-2">
            <span className="text-xs text-slate-400">
              Built-in stdio MCP server with calculator, weather, echo, slow-task, error-sim, resources, and prompts.
            </span>
          </div>
        )}

        {mode === 'stdio' && (
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <input
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              placeholder="Command (e.g. npx, node, uvx)"
              className="w-40 rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
            />
            <input
              value={argsText}
              onChange={(e) => setArgsText(e.target.value)}
              placeholder="Arguments or JSON string array"
              className="min-w-56 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleSaveProfile().catch(reportError)}
              className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-300 hover:border-slate-500"
            >
              Save
            </button>
          </div>
        )}

        {mode === 'http' && (
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://mcp.example.com/mcp"
              className="min-w-64 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
            />
            <input
              type="password"
              value={authToken}
              onChange={(e) => setAuthToken(e.target.value)}
              placeholder="Bearer token (optional)"
              className="w-48 rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleSaveProfile().catch(reportError)}
              className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-300 hover:border-slate-500"
            >
              Save
            </button>
          </div>
        )}

        {mode === 'saved' && (
          <div className="flex flex-1 flex-wrap items-center gap-2">
            {profiles.length === 0 && discovered.length === 0 ? (
              <span className="text-xs text-slate-500">
                No saved profiles or discovered configs (.mcp.json, Claude Desktop, Codex) found.
              </span>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {profiles.map((p) => (
                  <div key={p.name} className="flex gap-1">
                  <button
                    disabled={connecting}
                    type="button"
                    onClick={() =>
                      void onConnect(
                        p.transport === 'http'
                          ? { mode: 'http', url: p.url, headers: p.headers }
                          : { mode: 'stdio', command: p.command, args: p.args, env: p.env },
                      )
                    }
                    className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-xs text-cyan-200 hover:bg-cyan-500/20"
                  >
                    ★ {p.name}
                  </button>
                  <button type="button" aria-label={'Delete ' + p.name}
                    className="px-1 text-slate-400 hover:text-rose-300"
                    onClick={() => void removeProfile(p.name).catch(reportError)}>×</button>
                  </div>
                ))}
                {discovered.map((d) => (
                  <button
                    disabled={connecting}
                    title={d.sourcePath}
                    key={`d-${d.source}-${d.name}`}
                    type="button"
                    onClick={() =>
                      void onConnect(
                        d.transport === 'http'
                          ? { mode: 'http', url: d.url, headers: d.headers }
                          : { mode: 'stdio', command: d.command, args: d.args, env: d.env },
                      )
                    }
                    className="rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs text-slate-200 hover:border-cyan-500/50"
                  >
                    {d.name} <span className="text-slate-400">({d.source})</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {mode !== 'saved' && (
          <button
            type="button"
            disabled={connecting}
            onClick={() => void handleConnect().catch(reportError)}
            className="inline-flex items-center gap-1.5 rounded-md bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 transition"
          >
            <Plug className="h-3.5 w-3.5" />
            {connecting ? 'Connecting…' : 'Connect'}
          </button>
        )}
      </div>
    </header>
  );
}
