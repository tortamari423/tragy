import { AGENTS } from './agents';
import { computeCost, getModel, listModels, modelQuality, pickJudgeModel, tryGetModel } from './modelCatalog';
import { AGENT_MODEL_CLASS, CLASS_META, escalateClass } from './modelClasses';
import { quota } from './quota';
import { clamp } from './format';
import type {
  AgentId,
  Capability,
  Mode,
  ModelClass,
  ModelInfo,
  QualityDial,
  RouteCandidate,
  RouteDecision,
  RouteDegradation } from
'./types';

const DEEP_MARKERS = [
'why',
'compare',
'trade-off',
'tradeoff',
'architecture',
'strategy',
'refactor',
'migrate',
'design',
'explain',
'analyse',
'analyze',
'proof',
'algorithm'];


const STRUCTURE_MARKERS = ['outline', 'plan', 'sections', 'essay', 'document', 'spec', 'rfc', 'report'];
const CODE_MARKERS = ['code', 'function', 'component', 'typescript', 'hook', 'api', 'test', 'sql'];

export interface ComplexitySignal {
  label: string;
  weight: number;
}

export interface ClassificationResult {
  complexity: 1 | 2 | 3 | 4 | 5;
  confidence: number;
  signals: ComplexitySignal[];
  usedLlm: boolean;
}

/**
 * Local heuristic first. On the free tier an avoided request is worth more
 * than a marginally better label, so the LLM classifier only runs when the
 * heuristic is genuinely unsure — and then on class:fast.
 */
export function classifyComplexity(
prompt: string,
mode: Mode,
fileCount: number)
: ClassificationResult {
  const lower = prompt.toLowerCase();
  const words = lower.split(/\s+/).filter(Boolean).length;
  const signals: ComplexitySignal[] = [];
  let score = mode === 'text' ? 1 : mode === 'component' ? 2.4 : 3.4;
  signals.push({ label: `${mode} mode baseline`, weight: score });

  if (words > 45) {
    score += 0.6;
    signals.push({ label: `long prompt (${words} words)`, weight: 0.6 });
  } else if (words < 8) {
    score -= 0.4;
    signals.push({ label: `terse prompt (${words} words)`, weight: -0.4 });
  }

  const deep = DEEP_MARKERS.filter((m) => lower.includes(m));
  if (deep.length) {
    score += Math.min(1.2, deep.length * 0.5);
    signals.push({ label: `reasoning depth: ${deep.slice(0, 3).join(', ')}`, weight: 0.5 * deep.length });
  }
  const structure = STRUCTURE_MARKERS.filter((m) => lower.includes(m));
  if (structure.length) {
    score += 0.5;
    signals.push({ label: `long-form structure: ${structure[0]}`, weight: 0.5 });
  }
  const code = CODE_MARKERS.filter((m) => lower.includes(m));
  if (code.length) {
    score += 0.6;
    signals.push({ label: `code involved: ${code.slice(0, 2).join(', ')}`, weight: 0.6 });
  }
  if (fileCount > 6) {
    score += 0.5;
    signals.push({ label: `${fileCount} files in context`, weight: 0.5 });
  }
  const ambiguous = /(something|nice|better|improve|clean up|whatever|etc)/.test(lower);
  if (ambiguous) {
    score += 0.3;
    signals.push({ label: 'ambiguity markers present', weight: 0.3 });
  }

  const complexity = clamp(Math.round(score), 1, 5) as 1 | 2 | 3 | 4 | 5;
  const distance = Math.abs(score - complexity);
  const confidence = clamp(1 - distance * 1.6, 0.3, 0.99);
  // Quota is the scarce resource: only spend a request when truly unsure.
  return { complexity, confidence, signals, usedLlm: confidence < 0.5 };
}

export function qualityFloorFor(agent: AgentId, complexity: number, dial: QualityDial): number {
  const base = AGENTS[agent].qualityFloor;
  const dialShift = dial === 'economy' ? -1 : dial === 'maximum' ? 1 : 0;
  const complexityShift = complexity >= 4 ? 1 : complexity <= 2 ? -1 : 0;
  return clamp(base + dialShift + complexityShift, 1, 5);
}

/** Complexity nudges the class within the agent's assignment, never past it. */
export function classForAgent(agent: AgentId, complexity: number, dial: QualityDial): ModelClass {
  const assigned = AGENT_MODEL_CLASS[agent];
  if (dial === 'economy' && assigned === 'reasoning' && complexity <= 2) return 'balanced';
  if (dial === 'maximum' && assigned === 'balanced' && complexity >= 4) return 'reasoning';
  return assigned;
}

export interface RouteInput {
  agent: AgentId;
  complexity: 1 | 2 | 3 | 4 | 5;
  dial: QualityDial;
  contextTokens: number;
  expectedOutTokens?: number;
  interactive?: boolean;
  escalateFrom?: string;
  override?: string;
  extraCapabilities?: Capability[];
  /** For Quality Review — never grade the model that produced the work. */
  excludeModelId?: string;
}

function headroomFor(modelId: string): number {
  const snap = quota.getCachedSnapshot();
  return snap.models.find((m) => m.modelId === modelId)?.headroom ?? 1;
}

function describe(model: ModelInfo): string {
  return `${CLASS_META[model.modelClass].token} · ${model.displayName}`;
}

export function route(input: RouteInput): RouteDecision {
  const def = AGENTS[input.agent];
  const floor = qualityFloorFor(input.agent, input.complexity, input.dial);
  const required = [...def.requiredCapabilities, ...(input.extraCapabilities ?? [])];
  const expectedOut = input.expectedOutTokens ?? 900;

  let requestedClass = classForAgent(input.agent, input.complexity, input.dial);
  // Component escalates to reasoning when Quality Review rejected its output.
  if (input.escalateFrom) requestedClass = escalateClass(requestedClass);

  if (input.override) {
    const model = getModel(input.override);
    return {
      modelId: model.id,
      complexity: input.complexity,
      qualityFloor: floor,
      override: true,
      requestedClass,
      servedClass: model.modelClass,
      rationale: `Manual override — ${model.displayName} pinned for ${def.name}.`,
      candidates: [{ modelId: model.id, score: 1, note: 'user override' }],
      quotaNote: `${Math.round(headroomFor(model.id) * 100)}% of today's requests remain on this model.`
    };
  }

  // Quality Review resolves through the judge picker so self-grading is
  // detected and labelled rather than silently accepted.
  if (input.agent === 'qualityReview') {
    const judge = pickJudgeModel(input.excludeModelId);
    return {
      modelId: judge.model.id,
      complexity: input.complexity,
      qualityFloor: floor,
      requestedClass,
      servedClass: judge.model.modelClass,
      degradation: judge.degraded ? 'judge-self-grading' : undefined,
      rationale: judge.reason,
      candidates: [{ modelId: judge.model.id, score: 1, note: describe(judge.model) }],
      quotaNote: `${Math.round(headroomFor(judge.model.id) * 100)}% daily headroom on the judge model.`
    };
  }

  const candidates: RouteCandidate[] = [];
  const viable: {model: ModelInfo;quality: number;headroom: number;score: number;}[] = [];

  for (const model of listModels()) {
    if (input.excludeModelId && model.id === input.excludeModelId) {
      candidates.push({ modelId: model.id, score: 0, note: describe(model), rejected: 'excluded by caller' });
      continue;
    }
    const missing = required.filter((c) => !model.capabilities.includes(c));
    const quality = modelQuality(model, input.agent);
    const headroom = headroomFor(model.id);

    if (missing.length) {
      candidates.push({
        modelId: model.id,
        score: 0,
        note: `${quality}/5 quality`,
        rejected: `missing ${missing.join(', ')}`
      });
      continue;
    }
    if (model.contextWindow < input.contextTokens + expectedOut) {
      candidates.push({ modelId: model.id, score: 0, note: `${quality}/5 quality`, rejected: 'context window too small' });
      continue;
    }
    if (headroom <= 0) {
      candidates.push({
        modelId: model.id,
        score: 0,
        note: `${quality}/5 quality`,
        rejected: 'daily free quota exhausted'
      });
      continue;
    }

    // Class match dominates. Quota headroom breaks ties; latency matters only
    // for interactive steps. Cost is $0.00 on every row and cannot rank.
    const classDistance = Math.abs(CLASS_META[model.modelClass].rank - CLASS_META[requestedClass].rank);
    const latencyPenalty = input.interactive ? model.avgLatencyMs / 20_000 : 0;
    const score = 10 - classDistance * 4 + headroom * 2 - latencyPenalty;

    viable.push({ model, quality, headroom, score });
    candidates.push({
      modelId: model.id,
      score,
      note: `${describe(model)} · ${quality}/5 · ${Math.round(headroom * 100)}% headroom${
      input.interactive ? ` · ${model.avgLatencyMs}ms` : ''}`

    });
  }

  candidates.sort((a, b) => b.score - a.score);

  if (!viable.length) {
    const snap = quota.getCachedSnapshot();
    const fallback = listModels()[0] ?? getModel('');
    return {
      modelId: fallback.id,
      complexity: input.complexity,
      qualityFloor: floor,
      requestedClass,
      servedClass: fallback.modelClass,
      degradation: 'quota-downgrade',
      rationale: `Every free-tier model is out of quota or unusable for ${def.name}. Requests reset ${new Date(
        snap.resetAt
      ).toUTCString()}.`,
      candidates,
      quotaNote: 'Quota exhausted — the run will queue or fail with the reset timestamp.'
    };
  }

  const exact = viable.filter((v) => v.model.modelClass === requestedClass);
  const pool = exact.length ? exact : viable;
  pool.sort((a, b) => b.score - a.score || b.quality - a.quality);
  const chosen = pool[0];

  let degradation: RouteDegradation | undefined;
  if (!exact.length) degradation = 'quota-downgrade';else
  if (chosen.quality < floor) degradation = 'below-floor';

  const rationale = input.escalateFrom ?
  `Quality Review rejected ${tryGetModel(input.escalateFrom)?.displayName ?? 'the previous model'}. ${
  def.name} escalated to ${
  CLASS_META[requestedClass].token} → ${chosen.model.displayName}.` :
  degradation === 'quota-downgrade' ?
  `${CLASS_META[requestedClass].token} has no free-tier headroom left today, so ${def.name} was downgraded to ${CLASS_META[chosen.model.modelClass].token} → ${chosen.model.displayName}.` :
  `${def.name} is assigned ${CLASS_META[requestedClass].token}. The live catalog resolves that to ${
  chosen.model.displayName} at ${
  chosen.quality}/5 for this role (quality floor ${floor}, ${Math.round(
    chosen.headroom * 100
  )}% of today's requests remaining).`;

  return {
    modelId: chosen.model.id,
    complexity: input.complexity,
    qualityFloor: floor,
    requestedClass,
    servedClass: chosen.model.modelClass,
    degradation,
    rationale,
    candidates,
    escalatedFrom: input.escalateFrom,
    quotaNote: `${chosen.model.limits.rpm} RPM / ${chosen.model.limits.rpd} RPD free-tier budget · ${Math.round(
      chosen.headroom * 100
    )}% left today.`
  };
}

/** Kept for the estimate panels — always $0.00 on the free tier. */
export function estimateCostCents(modelId: string, tokensIn: number, tokensOut: number): number {
  return computeCost(modelId, tokensIn, tokensOut);
}