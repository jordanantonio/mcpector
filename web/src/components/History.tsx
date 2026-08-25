import type { InspectorState } from '../hooks/useInspectorState';
import { useRequest } from '../hooks/useRequest';
import { JsonViewer } from './JsonViewer';
import { ToolResult } from './Tools';

export function History({ history, clearHistory }: Pick<InspectorState, 'history' | 'clearHistory'>) {
  const { busy, error, run } = useRequest<void>();
  return (
    <section className="panel space-y-3">
      <div className="row justify-between">
        <h2>Tool calls ({history.length})</h2>
        <button className="secondary" disabled={busy || !history.length} onClick={() => run(clearHistory)}>
          Clear history
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!history.length && <p className="muted">Run a tool to see its arguments and result here.</p>}
      {history.map(entry => (
        <details className="space-y-3 border-t border-slate-800 pt-3" key={entry.id}>
          <summary>
            <span className="mr-3 font-mono">{entry.toolName}</span>
            {entry.isError && <span className="mr-3 text-rose-300">Error</span>}
            <span className="muted">{new Date(entry.timestamp).toLocaleString()} · {entry.latencyMs} ms</span>
          </summary>
          <h3>Arguments</h3>
          <JsonViewer value={entry.arguments} />
          <ToolResult entry={entry} />
        </details>
      ))}
    </section>
  );
}
