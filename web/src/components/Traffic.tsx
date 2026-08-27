import { useState } from 'react';
import { api } from '../api/client';
import type { InspectorState } from '../hooks/useInspectorState';
import { useRequest } from '../hooks/useRequest';
import type { JsonDiffEntry, TrafficEntry } from '../types';
import { JsonViewer } from './JsonViewer';

export function Traffic({ traffic, clearTraffic }: Pick<InspectorState, 'traffic' | 'clearTraffic'>) {
  const [query, setQuery] = useState('');
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [direction, setDirection] = useState('');
  const [selected, setSelected] = useState<number>();
  const [baseline, setBaseline] = useState<number>();
  const clear = useRequest<void>();
  const search = query.trim().toLowerCase();
  const matches = traffic.filter(frame =>
    (!errorsOnly || frame.isError) && (!direction || frame.direction === direction) &&
    (!search || frame.method?.toLowerCase().includes(search) ||
      JSON.stringify(frame.payload).toLowerCase().includes(search)));
  const current = matches.find(frame => frame.seq === selected) ?? matches.at(-1);
  const pinned = traffic.find(frame => frame.seq === baseline);

  return (
    <section className="space-y-4">
      <div className="row">
        <input className="field min-w-0 flex-1" type="search" aria-label="Search traffic"
          placeholder="Search methods and payloads" value={query} onChange={e => setQuery(e.target.value)} />
        <select className="field" aria-label="Direction" value={direction} onChange={e => setDirection(e.target.value)}>
          <option value="">Both directions</option><option value="in">Inbound</option><option value="out">Outbound</option>
        </select>
        <label><input type="checkbox" checked={errorsOnly} onChange={e => setErrorsOnly(e.target.checked)} /> Errors only</label>
        <a className="secondary" href="/api/traffic/export?format=json" download>Export JSON</a>
        <a className="secondary" href="/api/traffic/export?format=har" download>Export HAR</a>
        <button className="secondary" disabled={clear.busy || !traffic.length} onClick={() => clear.run(clearTraffic)}>Clear</button>
      </div>
      {clear.error && <p role="alert">{clear.error}</p>}
      <p className="muted">{matches.length} of {traffic.length} frames · Newest first · Exports include all recorded frames</p>
      <div className="grid gap-4 lg:grid-cols-[2fr_3fr]">
        <div className="panel max-h-72 overflow-auto p-2 lg:max-h-[60vh]">
          {matches.reverse().map(frame => (
            <button key={frame.seq} aria-pressed={frame === current} onClick={() => setSelected(frame.seq)}
              className="block w-full rounded-md p-3 text-left hover:bg-slate-800 aria-pressed:bg-cyan-500/10">
              <span className="muted">#{frame.seq} · {new Date(frame.timestamp).toLocaleTimeString()} · {frame.sizeBytes} B
                {frame.latencyMs !== undefined && ' · ' + frame.latencyMs + ' ms'}</span>
              <span className={'block font-mono text-xs ' + (frame.isError ? 'text-rose-300' : 'text-cyan-200')}>
                {frame.direction === 'in' ? '← IN' : '→ OUT'} · {frame.method} · {frame.kind} {frame.isError && '(error)'}
              </span>
            </button>
          ))}
          {!current && <p className="p-3">No matching frames</p>}
        </div>
        {current && (
          <div className="panel space-y-3">
            <div className="row justify-between">
              <h3>Frame #{current.seq} · ~{current.estimatedTokens} tokens</h3>
              <button className="secondary" onClick={() => setBaseline(pinned ? undefined : current.seq)}>
                {pinned ? 'Unpin #' + pinned.seq : 'Pin for comparison'}
              </button>
            </div>
            <JsonViewer value={current.payload} />
            {pinned && (pinned === current ? <p className="muted">Select a second frame to compare.</p> :
              <Comparison key={current.seq} before={pinned} after={current} />)}
          </div>
        )}
      </div>
    </section>
  );
}

function Comparison({ before, after }: { before: TrafficEntry; after: TrafficEntry }) {
  const { run, busy, data, error } = useRequest<{ diffs: JsonDiffEntry[] }>();
  return (
    <div className="space-y-3">
      <button className="primary" disabled={busy} onClick={() => run(() => api.diffPayloads(before.payload, after.payload))}>
        Compare #{before.seq} with #{after.seq}
      </button>
      {error && <p role="alert">{error}</p>}
      {data && (data.diffs.length ? <JsonViewer value={data.diffs} /> : <p>Identical payloads</p>)}
    </div>
  );
}
