import { AGENTS } from './agents';
import { cosine, embed, estimateTokens, tokenizeWords } from './format';
import { computeCost } from './modelCatalog';
import type {
  AgentId,
  ComponentEntry,
  ContextBundle,
  ContextItem,
  DependencyEdge,
  DroppedItem,
  FileIndexEntry,
  MemoryDoc,
  Mode,
  TaskOptions } from
'./types';

export interface RetrievalInput {
  agent: AgentId;
  mode: Mode;
  prompt: string;
  options: TaskOptions;
  files: FileIndexEntry[];
  components: ComponentEntry[];
  memory: MemoryDoc[];
  edges: DependencyEdge[];
  memoryVersion: number;
  pinned: string[];
  excluded: string[];
}

/** Tier A: one distilled ≤600-token brief per memory_version, cached. */
const briefCache = new Map<string, {text: string;tokens: number;}>();

export function tierABrief(memory: MemoryDoc[], memoryVersion: number): {text: string;tokens: number;} {
  const key = `brief:${memoryVersion}:${memory.map((m) => m.hash).join('-')}`;
  const cached = briefCache.get(key);
  if (cached) return cached;

  const project = memory.find((m) => m.kind === 'project');
  const skill = memory.find((m) => m.kind === 'skill');
  const lines: string[] = [];
  if (project) {
    const goal = project.content.split('## Goal')[1]?.split('##')[0]?.trim() ?? '';
    const nonGoals = project.content.split('## Non-goals')[1]?.split('##')[0]?.trim() ?? '';
    lines.push(`GOAL: ${goal.replace(/\s+/g, ' ').slice(0, 320)}`);
    if (nonGoals) lines.push(`NON-GOALS: ${nonGoals.replace(/\s+/g, ' ').slice(0, 220)}`);
  }
  if (skill) {
    const rules = skill.content.
    split('\n').
    filter((l) => l.startsWith('- MUST')).
    slice(0, 4).
    join(' ');
    lines.push(`RULES: ${rules.slice(0, 320)}`);
  }
  const text = lines.join('\n');
  const value = { text, tokens: Math.min(600, estimateTokens(text)) };
  briefCache.set(key, value);
  return value;
}

interface Scored {
  file: FileIndexEntry;
  score: number;
  reason: ContextItem['reason'];
  reasonDetail: string;
}

const AGENT_QUERY_HINTS: Partial<Record<AgentId, string>> = {
  design: 'layout page view hierarchy tokens',
  component: 'component ui props variants tokens',
  programming: 'hook query state route types api',
  integration: 'router layout registry architecture',
  qualityReview: 'tokens accessibility states types'
};

export function buildContextBundle(input: RetrievalInput): ContextBundle {
  const def = AGENTS[input.agent];
  const budget = def.contextPolicy.tokenBudget;
  const items: ContextItem[] = [];
  const dropped: DroppedItem[] = [];
  const excluded = new Set(input.excluded);

  const push = (item: ContextItem) => {
    if (excluded.has(item.id)) {
      dropped.push({ label: item.label, tokens: item.tokens, reason: 'excluded by user' });
      return;
    }
    items.push(item);
  };

  /* ---- Tier A: the distilled brief, always ---- */
  const brief = tierABrief(input.memory, input.memoryVersion);
  const wantsBrief = input.mode !== 'text' || input.options.useProjectContext;
  if (wantsBrief && brief.tokens > 0) {
    push({
      id: 'ctx_brief',
      label: 'Project brief (Tier A, distilled)',
      kind: 'memory',
      reason: 'always',
      reasonDetail: `cached per memory_version v${input.memoryVersion}`,
      tokens: brief.tokens,
      includedAs: 'summary',
      score: 1
    });
  }

  /* Text Intelligence never receives project source — structurally. */
  if (input.mode === 'text') {
    const total = items.reduce((s, i) => s + i.tokens, 0);
    if (!input.options.useProjectContext) {
      dropped.push({
        label: 'All project files',
        tokens: 0,
        reason: 'text mode never sends project source'
      });
    }
    return { items, totalTokens: total, budget, dropped, agent: input.agent };
  }

  /* ---- Tier B: full docs the role is entitled to ---- */
  for (const kind of def.contextPolicy.tierBDocs) {
    const doc = input.memory.find((m) => m.kind === kind);
    if (!doc) continue;
    push({
      id: `ctx_doc_${kind}`,
      label: `${kind}.md (full)`,
      kind: kind === 'skill' ? 'rules' : 'memory',
      reason: 'memory',
      reasonDetail: `${def.name} policy grants full ${kind}.md`,
      tokens: doc.tokenCount,
      includedAs: 'full',
      score: 0.98
    });
  }

  /* ---- always-include set: design tokens + shared types ---- */
  const tokenFile = input.files.find((f) => f.tags.includes('tokens'));
  if (tokenFile) {
    push({
      id: `ctx_${tokenFile.id}`,
      label: 'Design tokens',
      path: tokenFile.path,
      kind: 'tokens',
      reason: 'always',
      reasonDetail: 'every generated style value must reference a token',
      tokens: tokenFile.tokens,
      includedAs: 'full',
      score: 0.97
    });
  }
  if (def.contextPolicy.needsSource) {
    for (const typeFile of input.files.filter((f) => f.tags.includes('types')).slice(0, 2)) {
      push({
        id: `ctx_${typeFile.id}`,
        label: typeFile.path.split('/').pop() ?? typeFile.path,
        path: typeFile.path,
        kind: 'types',
        reason: 'always',
        reasonDetail: 'shared contracts required for type-safe output',
        tokens: Math.round(typeFile.tokens * 0.6),
        includedAs: 'summary',
        score: 0.95
      });
    }
  }

  /* ---- retrieval over the index ---- */
  const query = `${input.prompt} ${AGENT_QUERY_HINTS[input.agent] ?? ''} ${
  input.options.category ?? ''}`;

  const words = tokenizeWords(query);
  const queryVec = embed(query);
  const scored = new Map<string, Scored>();

  // (a) keyword / symbol match
  for (const file of input.files) {
    const haystack = `${file.path} ${file.summary} ${file.symbols.join(' ')} ${file.tags.join(' ')}`.toLowerCase();
    const hits = words.filter((w) => haystack.includes(w));
    if (hits.length) {
      scored.set(file.id, {
        file,
        score: 0.55 + Math.min(0.4, hits.length * 0.12),
        reason: 'keyword',
        reasonDetail: `matches ${hits.slice(0, 3).join(', ')}`
      });
    }
  }

  // (b) vector search
  const vectorRanked = input.files.
  map((file) => ({
    file,
    sim: cosine(queryVec, embed(`${file.path} ${file.summary} ${file.tags.join(' ')}`))
  })).
  sort((a, b) => b.sim - a.sim).
  slice(0, 8);
  for (const { file, sim } of vectorRanked) {
    if (sim < 0.12) continue;
    const existing = scored.get(file.id);
    if (existing) {
      existing.score += sim * 0.3;
      existing.reasonDetail += ` · similarity ${sim.toFixed(2)}`;
    } else {
      scored.set(file.id, {
        file,
        score: 0.35 + sim * 0.5,
        reason: 'vector',
        reasonDetail: `nearest neighbour · similarity ${sim.toFixed(2)}`
      });
    }
  }

  // (c) 1-hop graph expansion
  const matchedIds = [...scored.keys()];
  for (const id of matchedIds) {
    const neighbours = input.edges.
    filter((e) => e.from === id || e.to === id).
    map((e) => e.from === id ? e.to : e.from);
    for (const nid of neighbours.slice(0, 2)) {
      if (scored.has(nid)) continue;
      const file = input.files.find((f) => f.id === nid);
      if (!file) continue;
      const source = scored.get(id)!.file.path.split('/').pop();
      scored.set(nid, {
        file,
        score: 0.3,
        reason: 'graph',
        reasonDetail: `1-hop dependency of ${source}`
      });
    }
  }

  /* ---- rank: relevance × recency × edit-frequency ÷ token cost ---- */
  const now = Date.now();
  const ranked = [...scored.values()].
  map((s) => {
    const ageDays = (now - s.file.lastIndexedAt) / 86_400_000;
    const recency = 1 / (1 + ageDays / 14);
    const churn = 1 + Math.min(0.6, s.file.editFrequency / 30);
    const value = s.score * recency * churn / Math.log2(64 + s.file.tokens);
    return { ...s, value };
  }).
  sort((a, b) => b.value - a.value);

  /* ---- nearest registry components (component-facing agents) ---- */
  if (input.agent === 'component' || input.agent === 'design') {
    const nearby = input.components.
    map((c) => ({
      c,
      sim: cosine(queryVec, embed(`${c.name} ${c.category} ${c.description} ${c.variants.join(' ')}`))
    })).
    sort((a, b) => b.sim - a.sim).
    slice(0, input.agent === 'component' ? 5 : 3);
    for (const { c, sim } of nearby) {
      push({
        id: `ctx_${c.id}`,
        label: `${c.name} — registry entry`,
        path: c.path,
        kind: 'component',
        reason: 'registry',
        reasonDetail: `nearest existing component in ${c.category} · similarity ${sim.toFixed(2)}`,
        tokens: Math.round(c.tokens * 0.45),
        includedAs: 'summary',
        score: 0.6 + sim
      });
    }
  }

  /* ---- pin overrides ---- */
  for (const pinnedId of input.pinned) {
    const file = input.files.find((f) => `ctx_${f.id}` === pinnedId);
    if (!file || items.some((i) => i.id === pinnedId)) continue;
    push({
      id: pinnedId,
      label: file.path.split('/').pop() ?? file.path,
      path: file.path,
      kind: 'file',
      reason: 'pinned',
      reasonDetail: 'pinned by you for this run',
      tokens: file.tokens,
      includedAs: 'full',
      score: 1
    });
  }

  /* ---- pack to budget: summaries preferred, drops are logged loudly ---- */
  let used = items.reduce((s, i) => s + i.tokens, 0);
  const mustEditCount = def.contextPolicy.needsSource ? 2 : 0;
  let takenFull = 0;

  for (const entry of ranked) {
    const id = `ctx_${entry.file.id}`;
    if (items.some((i) => i.id === id)) continue;
    const wantsFull = takenFull < mustEditCount && entry.reason !== 'graph';
    const summaryTokens = Math.max(48, estimateTokens(entry.file.summary) + 40);
    const cost = wantsFull ? entry.file.tokens : summaryTokens;

    if (used + cost > budget) {
      // degrade to a summary before dropping
      if (wantsFull && used + summaryTokens <= budget) {
        push({
          id,
          label: entry.file.path.split('/').pop() ?? entry.file.path,
          path: entry.file.path,
          kind: 'file',
          reason: entry.reason,
          reasonDetail: `${entry.reasonDetail} · degraded to summary to fit budget`,
          tokens: summaryTokens,
          includedAs: 'summary',
          score: entry.value
        });
        used += summaryTokens;
        continue;
      }
      dropped.push({
        label: entry.file.path,
        tokens: cost,
        reason: `budget exhausted at ${used}/${budget} tokens`
      });
      continue;
    }

    push({
      id,
      label: entry.file.path.split('/').pop() ?? entry.file.path,
      path: entry.file.path,
      kind: 'file',
      reason: entry.reason,
      reasonDetail: entry.reasonDetail,
      tokens: cost,
      includedAs: wantsFull ? 'full' : 'summary',
      score: entry.value
    });
    used += cost;
    if (wantsFull) takenFull += 1;
  }

  return {
    items,
    totalTokens: items.reduce((s, i) => s + i.tokens, 0),
    budget,
    dropped,
    agent: input.agent
  };
}

export function bundleHash(bundle: ContextBundle): string {
  return bundle.items.
  map((i) => `${i.id}:${i.tokens}:${i.includedAs}`).
  sort().
  join('|');
}

export function estimateBundleCost(bundle: ContextBundle, modelId: string, expectedOut = 900): number {
  return computeCost(modelId, bundle.totalTokens, expectedOut);
}