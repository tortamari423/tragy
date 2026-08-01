import { cosine, embed, hash } from './format';
import { computeCost } from './modelCatalog';
import type { AgentId, CacheEntry, CacheHit } from './types';

const PROMPT_TEMPLATE_VERSION = 3;
const SEMANTIC_THRESHOLD = 0.96;

export interface CacheKeyInput {
  agent: AgentId;
  modelId: string;
  contextHash: string;
  memoryVersion: number;
  resolvedPrompt: string;
  options: unknown;
}

export function cacheKey(input: CacheKeyInput): string {
  return hash(
    [
    input.agent,
    input.modelId,
    `tpl${PROMPT_TEMPLATE_VERSION}`,
    input.contextHash,
    `mem${input.memoryVersion}`,
    input.resolvedPrompt.trim().toLowerCase(),
    JSON.stringify(input.options ?? {})].
    join('::')
  );
}

export interface CacheLookup {
  hit: CacheHit;
  entry?: CacheEntry;
  similarity?: number;
}

export function lookupCache(
entries: Record<string, CacheEntry>,
input: CacheKeyInput)
: CacheLookup {
  const key = cacheKey(input);
  const exact = entries[key];
  if (exact) return { hit: 'exact', entry: exact };

  // semantic near-miss: same context, near-identical intent
  const vec = embed(input.resolvedPrompt);
  let best: {entry: CacheEntry;sim: number;} | null = null;
  for (const entry of Object.values(entries)) {
    if (entry.agent !== input.agent) continue;
    if (entry.contextHash !== input.contextHash) continue;
    const sim = cosine(vec, entry.promptVector);
    if (sim >= SEMANTIC_THRESHOLD && (!best || sim > best.sim)) best = { entry, sim };
  }
  if (best) return { hit: 'semantic', entry: best.entry, similarity: best.sim };
  return { hit: false };
}

export function makeCacheEntry(
input: CacheKeyInput,
projectId: string,
response: string,
tokensIn: number,
tokensOut: number)
: CacheEntry {
  return {
    keyHash: cacheKey(input),
    projectId,
    agent: input.agent,
    modelId: input.modelId,
    contextHash: input.contextHash,
    promptVector: embed(input.resolvedPrompt),
    response,
    tokensIn,
    tokensOut,
    tokensSaved: 0,
    costSavedCents: 0,
    hitCount: 0,
    createdAt: Date.now()
  };
}

export function savingsFor(entry: CacheEntry): {tokensSaved: number;costSavedCents: number;} {
  return {
    tokensSaved: entry.tokensIn + entry.tokensOut,
    costSavedCents: computeCost(entry.modelId, entry.tokensIn, entry.tokensOut)
  };
}