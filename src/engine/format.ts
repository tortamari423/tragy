/** Deterministic helpers shared by the whole engine. No randomness anywhere:
 *  the same project + prompt must always produce the same numbers. */

let counter = 0;

export function uid(prefix = 'id'): string {
  counter += 1;
  return `${prefix}_${counter.toString(36)}${Date.now().toString(36).slice(-4)}`;
}

/** FNV-1a — short stable hash used for content hashes and cache keys. */
export function hash(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** ~3.7 chars per token for source code, 4.1 for prose. */
export function estimateTokens(text: string, kind: 'code' | 'prose' = 'prose'): number {
  if (!text) return 0;
  return Math.max(1, Math.round(text.length / (kind === 'code' ? 3.7 : 4.1)));
}

const STOP = new Set([
'the',
'a',
'an',
'and',
'or',
'for',
'with',
'that',
'this',
'into',
'from',
'make',
'build',
'create',
'add',
'to',
'of',
'in',
'on',
'is',
'it',
'be']
);

export function tokenizeWords(text: string): string[] {
  return text.
  toLowerCase().
  split(/[^a-z0-9]+/).
  filter((w) => w.length > 2 && !STOP.has(w));
}

/** Deterministic 48-dim pseudo-embedding — good enough for stable
 *  nearest-neighbour ordering in the prototype. */
export function embed(text: string): number[] {
  const dims = 48;
  const vec = new Array(dims).fill(0);
  for (const word of tokenizeWords(text)) {
    const h = parseInt(hash(word), 16);
    for (let i = 0; i < 3; i += 1) {
      const idx = (h >> i * 5) % dims;
      vec[idx] += 1 / (i + 1);
    }
  }
  const mag = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
  return vec.map((v) => v / mag);
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) dot += a[i] * b[i];
  return dot;
}

export function formatCents(cents: number, opts: {precise?: boolean;} = {}): string {
  const dollars = cents / 100;
  if (dollars === 0) return '$0.00';
  if (opts.precise && dollars < 0.01) return `$${dollars.toFixed(4)}`;
  if (dollars < 1) return `$${dollars.toFixed(3).replace(/0$/, '')}`;
  if (dollars < 100) return `$${dollars.toFixed(2)}`;
  return `$${Math.round(dollars).toLocaleString()}`;
}

export function formatTokens(tokens: number): string {
  if (tokens < 1000) return `${tokens}`;
  if (tokens < 100_000) return `${(tokens / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return `${Math.round(tokens / 1000)}k`;
}

export function formatLatency(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`;
}

export function relativeTime(ts: number, now = Date.now()): string {
  const diff = Math.max(0, now - ts);
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

export function clockTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/** Subsequence fuzzy match used by the command palette. */
export function fuzzyScore(query: string, target: string): number {
  if (!query) return 1;
  const q = query.toLowerCase();
  const t = target.toLowerCase();
  if (t.includes(q)) return 100 - t.indexOf(q);
  let qi = 0;
  let score = 0;
  let streak = 0;
  for (let i = 0; i < t.length && qi < q.length; i += 1) {
    if (t[i] === q[qi]) {
      qi += 1;
      streak += 1;
      score += 2 + streak;
    } else {
      streak = 0;
    }
  }
  return qi === q.length ? score : 0;
}

export function titleCase(value: string): string {
  return value.replace(/(^|[\s-])([a-z])/g, (_, p, c) => p + c.toUpperCase());
}

/** "generate a data table with sorting" → "Data table with sorting" */
export function toTitle(prompt: string, max = 52): string {
  const cleaned = prompt.replace(/^\s*(please\s+)?/i, '').replace(/\s+/g, ' ').trim();
  const short = cleaned.length > max ? `${cleaned.slice(0, max - 1).trimEnd()}…` : cleaned;
  return short.charAt(0).toUpperCase() + short.slice(1);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}