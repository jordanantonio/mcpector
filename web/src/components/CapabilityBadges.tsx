import type { SessionStatus } from '../types';

interface CapabilityBadgesProps {
  status: SessionStatus | null;
}

export function CapabilityBadges({ status }: CapabilityBadgesProps) {
  if (!status?.connected || !status.initializeResult) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-xs text-slate-400">
        <span className="h-2 w-2 rounded-full bg-slate-500" />
        Disconnected
      </span>
    );
  }

  const { serverInfo, protocolVersion, capabilities } = status.initializeResult;
  const activeCaps = Object.keys(capabilities);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
        <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
        {serverInfo.name} <span className="text-emerald-400/70">v{serverInfo.version}</span>
      </span>

      <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-xs text-slate-300">
        MCP {protocolVersion}
      </span>

      {status.handshakeLatencyMs !== undefined && (
        <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-xs text-amber-300">
          {status.handshakeLatencyMs}ms
        </span>
      )}

      {activeCaps.map((cap) => (
        <span
          key={cap}
          className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-xs text-cyan-300"
        >
          {cap}
        </span>
      ))}
    </div>
  );
}
