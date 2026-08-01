/**
 * AI LAB — evaluation, live-testing and tuning subsystem.
 *
 * These types mirror the server-side model 1:1 (model_catalog tiers,
 * prompt_versions, datasets, dataset_items, experiments, experiment_runs,
 * run_scores, judgements, live_traces, router_policies, annotations) so the
 * simulated harness can be swapped for real provider calls without touching
 * the UI layer.
 */

import type { AgentId, ModelClass } from '../types';

/* ------------------------------------------------------------- providers */

export type ProviderTier = 'local' | 'free' | 'cheap' | 'standard' | 'premium';

/**
 * V1 SCOPE LOCK: exactly one provider. Kept as a union rather than a literal
 * so adding one in V2 is a single-token change plus a folder.
 */
export type LabProviderId = 'gemini';

export type KeyStatus = 'valid' | 'missing' | 'invalid' | 'not-required';

export interface LabProvider {
  id: LabProviderId;
  label: string;
  tier: ProviderTier;
  baseUrl: string;
  keyStatus: KeyStatus;
  /** number of keys in the round-robin pool */
  keyCount: number;
  trainsOnData: boolean;
  requiresPaymentMethod: boolean;
  note: string;
}

export interface LabModel {
  id: string;
  providerId: LabProviderId;
  modelKey: string;
  displayName: string;
  /** Agents reference a class; the router resolves class → model at call time. */
  modelClass: ModelClass;
  tier: ProviderTier;
  isFree: boolean;
  /** free-tier limits — null when the tier is paid or unmetered (local) */
  freeRpm: number | null;
  freeRpd: number | null;
  freeTpm: number | null;
  trainsOnData: boolean;
  requiresPaymentMethod: boolean;
  supportsPromptCache: boolean;
  supportsBatch: boolean;
  supportsStructuredOutput: boolean;
  supportsTools: boolean;
  supportsVision: boolean;
  contextWindow: number;
  knowledgeCutoff: string;
  availabilityStatus: 'ok' | 'degraded' | 'down' | 'unconfigured';
  /** dollars per million tokens — 0 for local and free tiers */
  inputCostPerMTok: number;
  outputCostPerMTok: number;
  avgLatencyMs: number;
  ttftMs: number;
  tokensPerSec: number;
  quality: Partial<Record<AgentId, number>> & {base: number;};
}

export type ErrorClass =
'rate_limit' |
'quota_exhausted' |
'overloaded' |
'invalid_request' |
'auth' |
'timeout'
/** A content filter blocked legitimate output. Never a model failure. */ |
'safety_blocked'
/** Native JSON-schema output failed Zod validation after one repair. */ |
'parse_failure';

export interface QuotaState {
  providerId: LabProviderId;
  requestsUsed: number;
  requestsLimit: number | null;
  tokensUsed: number;
  tokensLimit: number | null;
  rpmUsed: number;
  rpmLimit: number | null;
  /** ms timestamp of the next daily reset */
  resetAt: number;
  /** ms timestamp at which the current burn rate exhausts the day, null if never */
  projectedExhaustionAt: number | null;
  coolingDownKeys: number;
}

export interface CapabilityProbe {
  modelId: string;
  reachable: boolean;
  streaming: 'pass' | 'fail' | 'degraded';
  structured: 'pass' | 'fail' | 'degraded';
  tools: 'pass' | 'fail' | 'degraded' | 'skip';
  vision: 'pass' | 'fail' | 'skip';
  coldMs: number;
  warmMs: number;
  discoveredRpm: number | null;
  status: 'pass' | 'fail' | 'degraded';
  note: string;
}

export interface FallbackChain {
  agentId: AgentId;
  models: string[];
}

/* --------------------------------------------------------------- prompts */

export type PromptStatus = 'draft' | 'candidate' | 'champion' | 'archived';

export interface PromptParams {
  temperature: number;
  topP: number;
  maxTokens: number;
  stop: string[];
  seed: number | null;
  reasoningEffort: 'none' | 'low' | 'medium' | 'high';
  thinkingBudget: number;
}

export interface PromptVersion {
  id: string;
  agentId: AgentId;
  version: number;
  template: string;
  variables: string[];
  outputSchema: string;
  params: PromptParams;
  notes: string;
  parentVersionId: string | null;
  status: PromptStatus;
  createdBy: string;
  createdAt: number;
  tokenCount: number;
}

/* -------------------------------------------------------------- datasets */

export type DatasetKind = 'golden' | 'regression' | 'adversarial' | 'live_sample' | 'synthetic';

export interface Dataset {
  id: string;
  agentId: AgentId;
  name: string;
  description: string;
  kind: DatasetKind;
  createdAt: number;
}

export interface DatasetItem {
  id: string;
  datasetId: string;
  input: string;
  contextBundle: string;
  expected: string | null;
  tags: string[];
  difficulty: 1 | 2 | 3 | 4 | 5;
  source: 'authored' | 'live_capture' | 'synthetic' | 'playground';
  isFrozen: boolean;
}

/* ----------------------------------------------------------- experiments */

export interface VariantSpec {
  key: string;
  label: string;
  modelId: string;
  promptVersionId: string;
  params: PromptParams;
  /** context packer knobs — part of the swept parameter space */
  contextBudget: number;
  fewShot: 0 | 1 | 3;
  chainOfThought: boolean;
  selfCritique: boolean;
  ordering: 'relevance-first' | 'dependency-first';
}

export interface JudgeConfig {
  mode: 'pairwise' | 'absolute';
  judgeModelId: string;
  positionSwap: boolean;
  kappaThreshold: number;
}

export type ExperimentStatus =
'draft' |
'queued' |
'running' |
'paused' |
'done' |
'cancelled' |
'failed';

export interface Experiment {
  id: string;
  name: string;
  hypothesis: string;
  agentId: AgentId;
  datasetId: string;
  variants: VariantSpec[];
  judge: JudgeConfig;
  repeats: number;
  status: ExperimentStatus;
  freeOnly: boolean;
  costCeilingCents: number;
  createdAt: number;
  finishedAt: number | null;
  /** number of completed runs — drives the progress grid */
  completedRuns: number;
  pauseReason: string | null;
}

/* ---------------------------------------------------------------- scoring */

export type Dimension =
'typeSafety' |
'designAdherence' |
'accessibility' |
'architectureFit' |
'reusability' |
'performance' |
'completeness' |
'designTaste' |
'instructionFidelity';

export type GateId =
'schema' |
'typecheck' |
'lint' |
'tokens' |
'imports' |
'a11y' |
'dedupe' |
'completeness' |
'determinism';

export type GateStatus = 'pass' | 'fail' | 'warn' | 'skip';

export interface GateResult {
  id: GateId;
  status: GateStatus;
  detail: string;
}

export interface LabRun {
  id: string;
  experimentId: string;
  variantKey: string;
  itemId: string;
  repeatIndex: number;
  modelId: string;
  promptVersionId: string;
  output: string;
  parseOk: boolean;
  repairUsed: boolean;
  tokensIn: number;
  tokensOut: number;
  cachedTokens: number;
  costCents: number;
  ttftMs: number;
  latencyMs: number;
  finishReason: 'stop' | 'length' | 'error';
  error: ErrorClass | null;
  fallbackFromModelId: string | null;
  gates: GateResult[];
  gatesPassed: boolean;
  scores: Record<Dimension, number>;
  composite: number;
  failureSignature: string | null;
}

export interface Judgement {
  id: string;
  runAId: string;
  runBId: string;
  judgeModelId: string;
  winner: 'a' | 'b' | 'tie';
  margin: number;
  positionSwapped: boolean;
  consistent: boolean;
  rationale: string;
}

export interface Annotation {
  id: string;
  runAId: string;
  runBId: string;
  verdict: 'a' | 'b' | 'tie' | 'both_bad';
  annotator: string;
  comment: string;
  createdAt: number;
  judgeVerdict: 'a' | 'b' | 'tie';
}

/* ------------------------------------------------------------ production */

export type UserVerdict = 'accepted' | 'edited' | 'rejected' | 'reverted';

export interface LiveTrace {
  id: string;
  ts: number;
  agentId: AgentId;
  modelId: string;
  promptVersionId: string;
  tokensIn: number;
  tokensOut: number;
  costCents: number;
  latencyMs: number;
  cacheHit: boolean;
  verdict: UserVerdict;
  editDistance: number;
  escalatedFromModelId: string | null;
  sampledForDataset: boolean;
  errorClass: ErrorClass | null;
  complexity: 1 | 2 | 3 | 4 | 5;
}

/* ---------------------------------------------------------------- router */

export interface RouterCell {
  agentId: AgentId;
  complexity: 1 | 2 | 3 | 4 | 5;
  modelId: string;
  quality: number;
  costPerTaskCents: number;
  /** 0–1 confidence margin above the quality floor */
  confidence: number;
  manualOverride: boolean;
  verified: boolean;
}

export interface RouterPolicy {
  id: string;
  version: number;
  createdAt: number;
  isActive: boolean;
  cells: RouterCell[];
  qualityFloors: Partial<Record<AgentId, number>>;
  escalation: {maxRetries: number;trigger: string;};
  sourceExperimentId: string | null;
  costPerAcceptedCents: number;
  acceptanceRate: number;
  note: string;
}

/* --------------------------------------------------------------- canary  */

export interface Guardrail {
  id: string;
  label: string;
  limit: string;
  championValue: number;
  candidateValue: number;
  unit: '%' | 'ms' | '$';
  breached: boolean;
}

export interface Canary {
  id: string;
  agentId: AgentId;
  label: string;
  championModelId: string;
  candidateModelId: string;
  trafficPct: number;
  status: 'draft' | 'shadow' | 'running' | 'halted' | 'promoted';
  sampleSize: number;
  minSample: number;
  guardrails: Guardrail[];
  startedAt: number;
  haltReason: string | null;
}