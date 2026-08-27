import { api } from '../api/client';
import { useRequest } from '../hooks/useRequest';
import type { GetPromptResponse, McpPrompt } from '../types';
import { Catalog } from './Catalog';
import { JsonViewer } from './JsonViewer';

export function Prompts({ prompts }: { prompts: McpPrompt[] }) {
  return (
    <Catalog items={prompts} label="prompts" identify={p => p.name}>
      {prompt => <PromptForm prompt={prompt} />}
    </Catalog>
  );
}

function PromptForm({ prompt }: { prompt: McpPrompt }) {
  const { run, busy, error, data } = useRequest<GetPromptResponse>();
  return (
    <section className="panel space-y-4">
      <h2>{prompt.name}</h2>
      <p>{prompt.description}</p>
      <form className="space-y-4" onSubmit={event => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        const args = Object.fromEntries([...values].filter(([, value]) => value !== '')) as Record<string, string>;
        void run(() => api.getPrompt(prompt.name, args));
      }}>
        {prompt.arguments?.map(arg => (
          <label key={arg.name} className="block">
            {arg.name} {arg.required ? '(required)' : '(optional)'}
            <span className="muted block">{arg.description}</span>
            <textarea className="field mt-2 block w-full" name={arg.name} required={arg.required} />
          </label>
        ))}
        <button className="primary" disabled={busy}>{busy ? 'Fetching…' : 'Get prompt'}</button>
      </form>
      {error && <p role="alert" className="text-rose-300">{error}</p>}
      {data && <p className="muted">{data.result.messages.length} messages · {data.latencyMs} ms</p>}
      {data?.result.messages.map((message, index) => (
        <article key={index} className="space-y-2">
          <h3 className="capitalize">{message.role}</h3>
          <JsonViewer value={message.content.text ?? message.content} />
        </article>
      ))}
    </section>
  );
}
