export interface PayloadMetrics {
  bytes: number;
  characters: number;
  estimatedTokens: number;
}

/**
 * Estimates LLM token count for text or JSON payloads using a fast
 * heuristic (~4 chars per token for prose/JSON with punctuation adjustment).
 */
export function estimateTokens(input: string | unknown): number {
  const text = typeof input === 'string' ? input : JSON.stringify(input ?? '');
  if (!text) return 0;

  // Count whitespace-separated words and punctuation tokens as a lightweight BPE proxy
  const charBased = Math.ceil(text.length / 4);
  const symbolMatches = text.match(/[{}\[\]:,"'()]/g);
  const symbolOverhead = symbolMatches ? Math.floor(symbolMatches.length * 0.15) : 0;
  return Math.max(1, charBased + symbolOverhead);
}

export function measurePayload(input: string | unknown): PayloadMetrics {
  const text = typeof input === 'string' ? input : JSON.stringify(input ?? '');
  const bytes = Buffer.byteLength(text, 'utf8');
  return {
    bytes,
    characters: text.length,
    estimatedTokens: estimateTokens(text),
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
