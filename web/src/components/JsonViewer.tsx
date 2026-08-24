import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface JsonViewerProps {
  value: unknown;
  maxHeight?: string;
}

export function JsonViewer({ value, maxHeight = 'max-h-96' }: JsonViewerProps) {
  const [copied, setCopied] = useState(false);
  const formatted =
    typeof value === 'string' ? value : JSON.stringify(value, null, 2) ?? 'undefined';

  const handleCopy = () => {
    void navigator.clipboard.writeText(formatted).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <div className="relative group rounded-lg border border-slate-800 bg-slate-950/90">
      <button
        type="button"
        onClick={handleCopy}
        className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900/90 px-2 py-1 text-xs text-slate-300 opacity-0 transition group-hover:opacity-100 hover:border-cyan-500/60 hover:text-cyan-300"
      >
        {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
        {copied ? 'Copied' : 'Copy'}
      </button>
      <pre
        className={`overflow-auto p-3 text-xs leading-relaxed text-slate-200 ${maxHeight}`}
      >
        <code>{formatted}</code>
      </pre>
    </div>
  );
}
