import { Doctor } from './components/Doctor';
import { Stderr } from './components/Stderr';
import { Traffic } from './components/Traffic';
import { Prompts } from './components/Prompts';
import { Resources } from './components/Resources';
import { History } from './components/History';
import { Tools } from './components/Tools';
import { useState } from 'react';
import { History as HistoryIcon, Wrench, Files, MessagesSquare, ArrowLeftRight, Terminal, Stethoscope, RefreshCw, Server } from 'lucide-react';
import { ConnectionBar } from './components/ConnectionBar';
import { JsonViewer } from './components/JsonViewer';
import { useInspectorState } from './hooks/useInspectorState';

const tabs = [
  { name: 'Tools', icon: Wrench },
  { name: 'History', icon: HistoryIcon },
  { name: 'Resources', icon: Files },
  { name: 'Prompts', icon: MessagesSquare },
  { name: 'Traffic', icon: ArrowLeftRight },
  { name: 'Stderr', icon: Terminal },
  { name: 'Doctor', icon: Stethoscope },
  { name: 'Overview', icon: Server },
] as const;

export function App() {
  const inspector = useInspectorState();
  const { status, connecting, error, setError } = inspector;
  const [active, setActive] = useState<typeof tabs[number]['name']>(tabs[0].name);

  return (
    <>
      <ConnectionBar status={status} connecting={connecting} profiles={inspector.profiles}
        discovered={inspector.discovered} onConnect={inspector.connect}
        onError={setError} onDisconnect={inspector.disconnect} onProfilesChanged={inspector.refreshProfiles} />
      <main className="mx-auto max-w-screen-2xl space-y-5 p-4 text-sm sm:p-6">
        {error && (
          <div role="alert" className="row rounded-lg border border-rose-800 bg-rose-950/40 p-3 text-rose-200">
            {error}
            <button className="ml-auto" onClick={() => setError(null)}>Dismiss</button>
          </div>
        )}
        <div className="row border-b border-slate-800">
          <nav aria-label="Inspector" className="flex flex-1 overflow-x-auto">
            {tabs.map(({ name, icon: Icon }) => (
              <button key={name} aria-current={name === active ? 'page' : undefined}
                className="flex items-center gap-2 border-b-2 border-transparent px-3 py-3 text-slate-400 hover:text-white aria-current:border-cyan-400 aria-current:text-cyan-300"
                onClick={() => setActive(name)}>
                <Icon size={16} />{name}
              </button>
            ))}
          </nav>
          <button className="secondary" disabled={connecting} onClick={inspector.refreshAll}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
        {active === 'Traffic' && <Traffic traffic={inspector.traffic} clearTraffic={inspector.clearTraffic} />}
        {active === 'Stderr' && <Stderr stderr={inspector.stderr} clearStderr={inspector.clearStderr} />}
        {active === 'History' && <History history={inspector.history} clearHistory={inspector.clearHistory} />}
        {!['History', 'Traffic', 'Stderr'].includes(active) && (!status?.connected ? (
          <section className="panel py-16 text-center">
            <Server className="mx-auto mb-3 text-cyan-400" />
            <h2>{connecting ? 'Connecting…' : 'Connect an MCP server'}</h2>
            <p className="mt-2 text-slate-400">Choose a trusted server above or try the built-in demo.</p>
          </section>
        ) : (
          <div key={status.target}>
            {active === 'Tools' && <Tools tools={inspector.tools} callTool={inspector.callTool} />}
            {active === 'Resources' && <Resources resources={inspector.resources} />}
            {active === 'Prompts' && <Prompts prompts={inspector.prompts} />}
            {active === 'Doctor' && <Doctor />}
            {active === 'Overview' && (
              <section className="panel space-y-4">
                <h2>Initialize response</h2>
                <p className="text-slate-400">{status.mode} · {status.target}</p>
                <JsonViewer value={status.initializeResult} maxHeight="max-h-[65vh]" />
              </section>
            )}
          </div>
        ))}
      </main>
    </>
  );
}
