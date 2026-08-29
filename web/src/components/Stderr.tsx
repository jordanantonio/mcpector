import type { InspectorState } from '../hooks/useInspectorState';
import { useRequest } from '../hooks/useRequest';
import { JsonViewer } from './JsonViewer';

export function Stderr({ stderr, clearStderr }: Pick<InspectorState, 'stderr' | 'clearStderr'>) {
  const { run, busy, error } = useRequest<void>();
  return (
    <section className="panel space-y-4">
      <div className="row justify-between">
        <h2>Server stderr ({stderr.length})</h2>
        <button className="secondary" disabled={busy || !stderr.length} onClick={() => run(clearStderr)}>Clear stderr</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {stderr.length ? (
        <JsonViewer maxHeight="max-h-[65vh]" value={stderr.map(e => e.timestamp + '  ' + e.line).join('\n')} />
      ) : <p className="muted">No stderr output captured. Only local processes provide stderr.</p>}
    </section>
  );
}
