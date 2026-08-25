import { Fragment, useState, type ReactNode } from 'react';

interface CatalogProps<T> {
  label: string;
  items: T[];
  identify: (item: T) => string;
  children: (item: T) => ReactNode;
}

export function Catalog<T extends { name: string }>({ label, items, identify, children }: CatalogProps<T>) {
  const [selected, setSelected] = useState('');
  const [search, setSearch] = useState('');
  const matches = items.filter(item =>
    (item.name + ' ' + identify(item)).toLowerCase().includes(search.trim().toLowerCase()));
  const current = matches.find(item => identify(item) === selected) ?? matches[0];

  if (!items.length) return <p className="panel">This server lists no {label}.</p>;
  return (
    <div className="grid gap-4 md:grid-cols-[16rem_1fr]">
      <aside className="panel self-start p-3">
        <input className="field mb-3 w-full" type="search" aria-label={'Filter ' + label}
          placeholder={'Filter ' + label} value={search} onChange={e => setSearch(e.target.value)} />
        <div className="max-h-48 overflow-auto md:max-h-[60vh]">
          {matches.map(item => (
            <button key={identify(item)} className="block w-full rounded-md px-3 py-2 text-left font-mono text-xs hover:bg-slate-800 aria-pressed:bg-cyan-400/10 aria-pressed:text-cyan-300"
              aria-pressed={current === item} onClick={() => setSelected(identify(item))}>
              {item.name}
              {item.name !== identify(item) && <span className="muted block">{identify(item)}</span>}
            </button>
          ))}
          {!matches.length && <p className="muted">No matches</p>}
        </div>
      </aside>
      {current && <Fragment key={identify(current)}>{children(current)}</Fragment>}
    </div>
  );
}
