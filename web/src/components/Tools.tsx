import { useState } from 'react';
import { Play } from 'lucide-react';
import type { InspectorState } from '../hooks/useInspectorState';
import { useRequest } from '../hooks/useRequest';
import type { JsonSchema, McpTool, ToolCallHistoryEntry } from '../types';
import { Catalog } from './Catalog';
import { JsonViewer } from './JsonViewer';

type CallTool = InspectorState['callTool'];

function initialArguments(schema: JsonSchema) {
  const fields = Object.entries(schema.properties ?? {})
    .filter(([name, prop]) => schema.required?.includes(name) || prop.default !== undefined)
    .map(([name, prop]) => {
      const fallback = prop.type === 'boolean' ? false : prop.type === 'array' ? [] :
        prop.type === 'object' ? {} : ['number', 'integer'].includes(String(prop.type)) ? 0 : '';
      return [name, prop.default ?? prop.enum?.[0] ?? fallback];
    });
  return JSON.stringify(Object.fromEntries(fields), null, 2);
}

export function Tools({ tools, callTool }: Pick<InspectorState, 'tools' | 'callTool'>) {
  return (
    <Catalog items={tools} identify={t => t.name} label="tools">
      {tool => <ToolEditor tool={tool} callTool={callTool} />}
    </Catalog>
  );
}

function ToolEditor({ tool, callTool }: { tool: McpTool; callTool: CallTool }) {
  const [args, setArgs] = useState(() => initialArguments(tool.inputSchema));
  const { run, busy, data, error } = useRequest<ToolCallHistoryEntry>();

  function submit() {
    void run(async () => {
      const parsed = JSON.parse(args);
      if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') {
        throw new Error('Arguments must be a JSON object.');
      }
      return callTool(tool.name, parsed);
    });
  }

  return (
    <section className="panel space-y-4">
      <h2 className="font-mono">{tool.name}</h2>
      <p className="text-slate-300">{tool.description}</p>
      <details>
        <summary className="mb-2 text-cyan-300">Input schema</summary>
        <JsonViewer value={tool.inputSchema} />
      </details>
      <label className="block">Arguments · JSON
        <textarea className="field mt-2 block w-full font-mono text-xs leading-6" rows={7}
          spellCheck={false} value={args} onChange={e => setArgs(e.target.value)} />
      </label>
      {tool.annotations?.destructiveHint && <p className="text-amber-300">This tool may make destructive changes.</p>}
      <button className="primary" disabled={busy} onClick={submit}>
        <Play size={14} /> {busy ? 'Running…' : 'Run tool'}
      </button>
      {error && <p role="alert" className="text-rose-300">{error}</p>}
      {data && <ToolResult entry={data} />}
    </section>
  );
}

export function ToolResult({ entry }: { entry: ToolCallHistoryEntry }) {
  return (
    <div className="space-y-2" role="status">
      <div className="row">
        <strong className={entry.isError ? 'text-rose-300' : 'text-emerald-300'}>
          {entry.isError ? 'Error' : 'Success'}
        </strong>
        <span className="muted">{entry.latencyMs} ms · {entry.bytes} bytes · ~{entry.estimatedTokens} tokens</span>
      </div>
      <JsonViewer value={entry.error ?? entry.result} />
    </div>
  );
}
