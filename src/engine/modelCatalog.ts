/**
 * model_catalog — a DATABASE-DRIVEN TABLE, not a hardcoded enum.
 *
 * Rows are discovered at runtime from the provider's models.list endpoint and
 * upserted here. config/gemini.models.ts is only ever consulted when discovery
 * fails. No concrete model version string may appear in this file.
 *
 * V1 scope lock: only free-tier Gemini rows exist. The `tier` concept
 * (local | free | cheap | standard | premium) is retained on purpose.
 */

import { seedDiscoveredModels } from '../lib/ai/providers/gemini/discovery';
import { PROVIDER_LABEL as REGISTRY_PROVIDER_LABEL, ROUTABLE_PROVIDER_IDS } from '../lib/ai/registry';
import type { DiscoveredModel } from '../lib/ai/providers/types';
import { CLASS_META } from './modelClasses';
import type { AgentId, ModelClass, ModelInfo } from './types';

/** Live catalog. Mutated in place so imported references stay valid. */
export const MODEL_CATALOG: ModelInfo[] = [];

export interface CatalogMeta {
  source: 'discovered' | 'seed-fallback';
  fetchedAt: number | null;
  note: string;
}

export const catalogMeta: CatalogMeta = {
  source: 'seed-fallback',
  fetchedAt: null,
  note: 'Awaiting discovery.'
};

const listeners = new Set<() => void>();

export function subscribeCatalog(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(): void {
  for (const l of listeners) l();
}

export function toModelInfo(providerId: string, model: DiscoveredModel, source: CatalogMeta['source']): ModelInfo {
  return {
    id: `${providerId}/${model.key}`,
    provider: providerId,
    modelKey: model.key,
    displayName: model.displayName,
    inputCostPerMTok: model.costPerMTokIn,
    outputCostPerMTok: model.costPerMTokOut,
    contextWindow: model.contextWindow,
    maxOutputTokens: model.maxOutputTokens,
    capabilities: model.capabilities,
    tier: model.tier,
    modelClass: model.suggestedClass,
    limits: model.limits,
    quality: model.quality as ModelInfo['quality'],
    avgLatencyMs: model.avgLatencyMs,
    enabled: true,
    supportsContextCaching: model.supportsContextCaching,
    trainsOnData: model.trainsOnData,
    source,
    discoveredAt: source === 'discovered' ? Date.now() : null
  };
}

/** Upsert discovered rows. Rows the provider stopped reporting are disabled,
 *  never silently deleted, so historical runs stay attributable. */
export function upsertModels(rows: ModelInfo[], meta: Partial<CatalogMeta> = {}): void {
  const seen = new Set(rows.map((r) => r.id));
  for (const row of rows) {
    const index = MODEL_CATALOG.findIndex((m) => m.id === row.id);
    if (index >= 0) MODEL_CATALOG[index] = { ...MODEL_CATALOG[index], ...row };else
    MODEL_CATALOG.push(row);
  }
  for (const existing of MODEL_CATALOG) {
    if (existing.provider === rows[0]?.provider && !seen.has(existing.id)) existing.enabled = false;
  }
  MODEL_CATALOG.sort((a, b) => CLASS_META[a.modelClass].rank - CLASS_META[b.modelClass].rank);
  Object.assign(catalogMeta, meta);
  emit();
}

/** Enabled, routable rows only. */
export function listModels(): ModelInfo[] {
  return MODEL_CATALOG.filter(
    (m) => m.enabled && (ROUTABLE_PROVIDER_IDS as readonly string[]).includes(m.provider)
  );
}

export function modelsForClass(cls: ModelClass): ModelInfo[] {
  return listModels().filter((m) => m.modelClass === cls);
}

/** class → concrete model, resolved at call time from the live catalog. */
export function defaultModelForClass(cls: ModelClass): ModelInfo {
  const exact = modelsForClass(cls);
  if (exact.length) return exact[0];
  const all = listModels();
  const byRank = [...all].sort(
    (a, b) =>
    Math.abs(CLASS_META[a.modelClass].rank - CLASS_META[cls].rank) -
    Math.abs(CLASS_META[b.modelClass].rank - CLASS_META[cls].rank)
  );
  return byRank[0] ?? MODEL_CATALOG[0] ?? PLACEHOLDER;
}

/** Never-undefined guard so a transient empty catalog cannot crash a render. */
const PLACEHOLDER: ModelInfo = {
  id: 'gemini/unresolved',
  provider: 'gemini',
  modelKey: 'unresolved',
  displayName: 'Resolving…',
  inputCostPerMTok: 0,
  outputCostPerMTok: 0,
  contextWindow: 32_000,
  maxOutputTokens: 8_192,
  capabilities: ['structuredOutput'],
  tier: 'free',
  modelClass: 'balanced',
  limits: { rpm: 0, rpd: 0, tpm: 0 },
  quality: { base: 1 },
  avgLatencyMs: 800,
  enabled: false,
  supportsContextCaching: false,
  trainsOnData: true,
  source: 'seed-fallback',
  discoveredAt: null
};

export function tryGetModel(id: string | undefined | null): ModelInfo | undefined {
  if (!id) return undefined;
  return (
    MODEL_CATALOG.find((m) => m.id === id) ??
    MODEL_CATALOG.find((m) => m.modelKey === id) ??
    MODEL_CATALOG.find((m) => id.endsWith(m.modelKey)));

}

/** Lenient by design: a stale id from history must render, not crash the view. */
export function getModel(id: string): ModelInfo {
  return tryGetModel(id) ?? defaultModelForClass('balanced') ?? PLACEHOLDER;
}

export function modelQuality(model: ModelInfo, agent: string): number {
  const specific = (model.quality as Record<string, number | undefined>)[agent];
  return specific ?? model.quality.base;
}

/** cents — always 0.00 on the free tier, but the arithmetic stays real so the
 *  displayed $0.00 is computed rather than asserted. */
export function computeCost(modelId: string, tokensIn: number, tokensOut: number): number {
  const m = getModel(modelId);
  return (tokensIn / 1e6 * m.inputCostPerMTok + tokensOut / 1e6 * m.outputCostPerMTok) * 100;
}

/**
 * Quality Review must not grade its own output. Returns the best reasoning-
 * class model that is NOT the model under review; flags DEGRADED when the
 * catalog cannot satisfy that.
 */
export function pickJudgeModel(
underReviewModelId: string | undefined,
agent: AgentId = 'qualityReview')
: {model: ModelInfo;degraded: boolean;reason: string;} {
  const pool = modelsForClass('reasoning').length ? modelsForClass('reasoning') : listModels();
  const distinct = pool.filter((m) => m.id !== underReviewModelId);
  if (distinct.length) {
    const best = [...distinct].sort((a, b) => modelQuality(b, agent) - modelQuality(a, agent))[0];
    return { model: best, degraded: false, reason: `Judged by ${best.displayName}, distinct from the model under review.` };
  }
  const only = pool[0] ?? defaultModelForClass('reasoning');
  return {
    model: only,
    degraded: true,
    reason: `Only one model in class:reasoning is available on the free tier, so ${only.displayName} is grading its own output. Scores are marked DEGRADED — SELF-GRADING RISK.`
  };
}

export const PROVIDER_LABEL: Record<string, string> = REGISTRY_PROVIDER_LABEL;

export const TIER_LABEL: Record<ModelInfo['tier'], string> = {
  local: 'Local',
  free: 'Free',
  cheap: 'Cheap',
  standard: 'Standard',
  premium: 'Premium'
};

/** Boot with the fallback seed so the app is never modelless; discovery
 *  replaces these rows as soon as a key validates. */
upsertModels(
  seedDiscoveredModels().map((m) => toModelInfo('gemini', m, 'seed-fallback')),
  {
    source: 'seed-fallback',
    fetchedAt: null,
    note: 'Seed fallback from config/gemini.models.ts — run discovery to replace.'
  }
);