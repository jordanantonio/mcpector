import { api } from '../api/client';
import { useRequest } from '../hooks/useRequest';
import type { McpResource, ReadResourceResponse } from '../types';
import { Catalog } from './Catalog';
import { JsonViewer } from './JsonViewer';

export function Resources({ resources }: { resources: McpResource[] }) {
  return (
    <Catalog items={resources} label="resources" identify={r => r.uri}>
      {resource => <ResourceReader resource={resource} />}
    </Catalog>
  );
}

function ResourceReader({ resource }: { resource: McpResource }) {
  const { run, busy, data, error } = useRequest<ReadResourceResponse>();
  return (
    <section className="panel space-y-4">
      <h2>{resource.name}</h2>
      <p className="muted font-mono">{resource.uri} · {resource.mimeType ?? 'Unknown type'}</p>
      <p>{resource.description}</p>
      <button className="primary" disabled={busy} onClick={() => run(() => api.readResource(resource.uri))}>
        {busy ? 'Reading…' : 'Read resource'}
      </button>
      {error && <p role="alert" className="text-rose-300">{error}</p>}
      {data && <p className="muted">{data.result.contents.length} parts · {data.latencyMs} ms</p>}
      {data?.result.contents.map((part, index) => (
        <article key={index} className="space-y-2">
          <h3>{part.uri} {part.blob !== undefined && '(base64)'}</h3>
          <JsonViewer value={part.text ?? part.blob ?? part} />
        </article>
      ))}
    </section>
  );
}
