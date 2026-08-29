import { api } from '../api/client';
import { useRequest } from '../hooks/useRequest';
import type { DoctorReport } from '../types';

const colors = { pass: 'text-emerald-300', warn: 'text-amber-300', fail: 'text-rose-300' };

export function Doctor() {
  const { data, busy, run, error } = useRequest<DoctorReport>();
  return (
    <section className="panel space-y-4">
      <div className="row justify-between">
        <h2>Protocol checks</h2>
        <button className="primary" disabled={busy} onClick={() => run(api.runDoctor)}>
          {busy ? 'Checking…' : 'Run doctor'}
        </button>
      </div>
      <p className="muted">Check the handshake, server identity, ping, tool schemas, error handling and stderr.
        The error check sends an intentionally unknown method.</p>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <p role="status" className={colors[data.overall]}>
            {data.passed} passed · {data.warnings} warnings · {data.failed} failed
          </p>
          {data.checks.map(check => (
            <article key={check.id} className="space-y-2 border-t border-slate-800 pt-3">
              <div className="row">
                <strong className={colors[check.status]}>{check.status.toUpperCase()}</strong>
                <h3>{check.title}</h3>
                <span className="muted">{check.durationMs} ms</span>
              </div>
              <p>{check.summary}</p>
              {check.details?.map((detail, i) => <p className="muted" key={i}>{detail}</p>)}
            </article>
          ))}
        </>
      )}
    </section>
  );
}
