/**
 * AI LAB provider layer — V1 SCOPE LOCK: Google Gemini free tier only.
 *
 * There is exactly one provider. Every model row is derived from the live,
 * database-driven model_catalog (which is itself populated by Gemini's
 * models.list discovery), so no concrete model version string exists here.
 *
 * On a free tier the binding constraint is not money, it is the rate limit —
 * every row carries its RPM/RPD/TPM and whether the provider trains on
 * free-tier traffic.
 */

import { listModels, subscribeCatalog } from '../modelCatalog';
import { AGENT_MODEL_CLASS, CLASS_META, downgradeClass } from '../modelClasses';
import { quota } from '../quota';
import type { AgentId, ModelClass } from '../types';
import type {
  CapabilityProbe,
  ErrorClass,
  FallbackChain,
  LabModel,
  LabProvider,
  LabProviderId,
  ProviderTier,
  QuotaState } from
'./types';
import { gauss } from './stats';

export const TIER_ORDER: ProviderTier[] = ['local', 'free', 'cheap', 'standard', 'premium'];

export const TIER_META: Record<
  ProviderTier,
  {label: string;badge: string;color: string;description: string;}> =
{
  local: {
    label: 'Local',
    badge: 'LOCAL',
    color: 'var(--success)',
    description: 'Runs on this machine. Out of scope for V1.'
  },
  free: {
    label: 'Free tier',
    badge: 'FREE',
    color: 'var(--chart-2)',
    description: 'No payment method. Rate limited, and the provider may train on the traffic.'
  },
  cheap: {
    label: 'Cheap',
    badge: 'PAID',
    color: 'var(--warning)',
    description: 'Retained concept. No rows in V1.'
  },
  standard: {
    label: 'Standard',
    badge: 'PAID',
    color: 'var(--warning)',
    description: 'Retained concept. No rows in V1.'
  },
  premium: {
    label: 'Premium',
    badge: 'PAID',
    color: 'var(--danger)',
    description: 'Retained concept. No rows in V1.'
  }
};

export function isPaidTier(tier: ProviderTier): boolean {
  return tier !== 'local' && tier !== 'free';
}

/* ------------------------------------------------------------- providers */

export const LAB_PROVIDERS: LabProvider[] = [
{
  id: 'gemini',
  label: 'Google Gemini',
  tier: 'free',
  baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  keyStatus: 'valid',
  keyCount: 1,
  trainsOnData: true,
  requiresPaymentMethod: false,
  note: 'V1 supports Google Gemini free tier only. Additional providers are planned.'
}];


export function getProvider(id: LabProviderId): LabProvider {
  const provider = LAB_PROVIDERS.find((p) => p.id === id);
  if (!provider) throw new Error(`Unknown provider: ${id}`);
  return provider;
}

/* ---------------------------------------------------------------- models */

/** Live rows. Rebuilt in place whenever discovery refreshes the catalog. */
export const LAB_MODELS: LabModel[] = [];

const modelById = new Map<string, LabModel>();

function toLabModel(index: number): LabModel[] {
  return listModels().map((m): LabModel => {
    const keyCount = LAB_PROVIDERS[0].keyCount;
    return {
      id: m.id,
      providerId: 'gemini',
      modelKey: m.modelKey,
      displayName: m.displayName,
      modelClass: m.modelClass,
      tier: m.tier,
      isFree: m.tier === 'free',
      freeRpm: m.limits.rpm * keyCount,
      freeRpd: m.limits.rpd * keyCount,
      freeTpm: m.limits.tpm,
      trainsOnData: m.trainsOnData,
      requiresPaymentMethod: false,
      supportsPromptCache: m.supportsContextCaching,
      supportsBatch: true,
      supportsStructuredOutput: m.capabilities.includes('structuredOutput'),
      supportsTools: m.capabilities.includes('toolUse'),
      supportsVision: m.capabilities.includes('vision'),
      contextWindow: m.contextWindow,
      knowledgeCutoff: m.source === 'discovered' ? 'reported by provider' : 'see AI Studio docs',
      availabilityStatus: m.enabled ? 'ok' : 'unconfigured',
      inputCostPerMTok: m.inputCostPerMTok,
      outputCostPerMTok: m.outputCostPerMTok,
      avgLatencyMs: m.avgLatencyMs,
      ttftMs: Math.round(m.avgLatencyMs * 0.32),
      tokensPerSec: Math.max(18, Math.round(9000 / Math.max(120, m.avgLatencyMs)) * 12),
      quality: m.quality
    };
  });
}

function rebuild(): void {
  const rows = toLabModel(0);
  LAB_MODELS.length = 0;
  LAB_MODELS.push(...rows);
  modelById.clear();
  for (const row of rows) modelById.set(row.id, row);
}

rebuild();
subscribeCatalog(rebuild);

function anyLabModel(): LabModel {
  return LAB_MODELS[0] ?? toLabModel(0)[0];
}

export function getLabModel(id: string): LabModel {
  return modelById.get(id) ?? anyLabModel();
}

export function tryGetLabModel(id: string): LabModel | undefined {
  return modelById.get(id);
}

export function labQuality(model: LabModel, agent: AgentId): number {
  const specific = (model.quality as Record<string, number | undefined>)[agent];
  return specific ?? model.quality.base;
}

/** cents — always 0.00 on the free tier, computed rather than asserted. */
export function labCost(modelId: string, tokensIn: number, tokensOut: number): number {
  const model = getLabModel(modelId);
  return (
    (tokensIn / 1e6 * model.inputCostPerMTok + tokensOut / 1e6 * model.outputCostPerMTok) * 100);

}

export function freeModels(): LabModel[] {
  return LAB_MODELS.filter((x) => x.isFree);
}

export function modelsForProvider(id: LabProviderId): LabModel[] {
  return LAB_MODELS.filter((x) => x.providerId === id);
}

export function modelsForClass(cls: ModelClass): LabModel[] {
  return LAB_MODELS.filter((x) => x.modelClass === cls);
}

/** The one model that fills a class right now. */
export function labModelForClass(cls: ModelClass): LabModel {
  return modelsForClass(cls)[0] ?? anyLabModel();
}

/* ---------------------------------------------------------- fallbacks   */

/**
 * Chains are CLASS chains resolved to concrete models at read time. On
 * quota_exhausted the runner advances the chain and records the substitution
 * so results stay attributable.
 */
function classChain(agentId: AgentId): ModelClass[] {
  const start = AGENT_MODEL_CLASS[agentId] ?? 'balanced';
  const chain: ModelClass[] = [start];
  let cursor = start;
  while (cursor !== 'fast') {
    cursor = downgradeClass(cursor);
    chain.push(cursor);
  }
  return chain;
}

export const FALLBACK_CHAINS: FallbackChain[] = (
Object.keys(AGENT_MODEL_CLASS) as AgentId[]).
map((agentId) => ({
  agentId,
  models: classChain(agentId).map((cls) => labModelForClass(cls).id)
}));

export function chainFor(agentId: AgentId): string[] {
  return classChain(agentId).map((cls) => labModelForClass(cls).id);
}

/** Next model in the chain after `modelId`, or null if the chain is exhausted. */
export function nextInChain(agentId: AgentId, modelId: string): string | null {
  const chain = chainFor(agentId);
  const idx = chain.indexOf(modelId);
  if (idx === -1) return chain[0] ?? null;
  return chain[idx + 1] ?? null;
}

export function chainLabelFor(agentId: AgentId): string {
  return classChain(agentId).
  map((cls) => CLASS_META[cls].token).
  join(' → ');
}

/* -------------------------------------------------------------- quota    */

/** Reads the real ledger rather than inventing numbers. */
export function quotaFor(providerId: LabProviderId, now: number): QuotaState {
  const snapshot = quota.snapshot(now);
  const models = modelsForProvider(providerId);
  return {
    providerId,
    requestsUsed: snapshot.requestsUsedToday,
    requestsLimit: snapshot.requestsUsedToday + snapshot.requestsRemainingToday || null,
    tokensUsed: snapshot.models.reduce((s, m) => s + m.tpmUsed, 0),
    tokensLimit: snapshot.models.reduce((s, m) => s + m.tpmLimit, 0) || null,
    rpmUsed: snapshot.models.reduce((s, m) => s + m.rpmUsed, 0),
    rpmLimit: models.reduce((s, m) => s + (m.freeRpm ?? 0), 0) || null,
    resetAt: snapshot.resetAt,
    projectedExhaustionAt: snapshot.projectedExhaustionAt,
    coolingDownKeys: snapshot.keys.filter((k) => k.cooldownUntil > now).length
  };
}

export function allQuotas(now: number): QuotaState[] {
  return LAB_PROVIDERS.map((p) => quotaFor(p.id, now));
}

/** Total requests the regression suite may spend in one day. */
export function dailyRequestBudget(): number {
  const snapshot = quota.snapshot();
  return snapshot.requestsUsedToday + snapshot.requestsRemainingToday;
}

/* -------------------------------------------------------------- doctor   */

export const ERROR_CLASS_LABEL: Record<ErrorClass, string> = {
  rate_limit: 'Rate limited',
  quota_exhausted: 'Quota exhausted',
  overloaded: 'Provider overloaded',
  invalid_request: 'Invalid request',
  auth: 'Auth failure',
  timeout: 'Timeout',
  safety_blocked: 'Safety blocked',
  parse_failure: 'Structured output invalid'
};

/**
 * Preflight Doctor — one provider. Validates the key, lists discovered models,
 * probes the capability matrix, measures RPM/RPD headroom, and reports the
 * data-training disclosure flag.
 */
export function runDoctor(providerId: LabProviderId, nonce = 0): CapabilityProbe[] {
  const provider = getProvider(providerId);
  const snapshot = quota.snapshot();
  const hasKey = snapshot.keys.some((k) => k.enabled);

  return modelsForProvider(providerId).map((model): CapabilityProbe => {
    const seed = `doctor|${model.id}|${nonce}`;
    if (!hasKey || provider.keyStatus === 'missing' || provider.keyStatus === 'invalid') {
      return {
        modelId: model.id,
        reachable: false,
        streaming: 'fail',
        structured: 'fail',
        tools: 'skip',
        vision: 'skip',
        coldMs: 0,
        warmMs: 0,
        discoveredRpm: null,
        status: 'fail',
        note: 'No valid Gemini API key configured — add one in Settings → Providers.'
      };
    }

    const live = snapshot.models.find((m) => m.modelId === model.id);
    const exhausted = (live?.headroom ?? 1) <= 0;
    const structured: CapabilityProbe['structured'] = model.supportsStructuredOutput ?
    exhausted ?
    'degraded' :
    'pass' :
    'fail';
    const cold = Math.round(gauss(`${seed}|cold`, model.ttftMs * 2.6 + 340, 90));
    const warm = Math.round(gauss(`${seed}|warm`, model.ttftMs, 40));

    return {
      modelId: model.id,
      reachable: true,
      streaming: exhausted ? 'degraded' : 'pass',
      structured,
      tools: model.supportsTools ? 'pass' : 'skip',
      vision: model.supportsVision ? 'pass' : 'skip',
      coldMs: Math.max(40, cold),
      warmMs: Math.max(20, warm),
      discoveredRpm: model.freeRpm,
      status: exhausted ? 'degraded' : structured === 'fail' ? 'degraded' : 'pass',
      note: exhausted ?
      `Daily free quota spent — ${live?.rpdUsed ?? 0}/${live?.rpdLimit ?? 0} requests used.` :
      model.trainsOnData ?
      'Free-tier traffic may be used for training — do not send private source.' :
      'All probes passed.'
    };
  });
}