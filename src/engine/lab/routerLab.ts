/**
 * Router calibration loop.
 *
 * The router table is derived from measured quality-vs-cost, not hand-written.
 * For each (agent, complexity) cell we pick the cheapest model that clears the
 * quality floor with a confidence margin, and we record how confident that
 * choice is so the heatmap can be honest about weak cells.
 */

import type { AgentId } from '../types';
import { AGENT_LIST } from '../agents';
import type { LiveTrace, RouterCell, RouterPolicy } from './types';
import { LAB_MODELS, getLabModel, labCost, labModelForClass, labQuality } from './providers';
import { rand01, randInt } from './stats';

export const COMPLEXITIES: (1 | 2 | 3 | 4 | 5)[] = [1, 2, 3, 4, 5];

export const COMPLEXITY_LABEL: Record<number, string> = {
  1: 'Trivial',
  2: 'Simple',
  3: 'Moderate',
  4: 'Complex',
  5: 'Deep'
};

/** Quality floor rises with complexity — a deep task cannot ride a 2/5 model. */
export function floorFor(agentId: AgentId, complexity: number, base: number): number {
  const shift = complexity <= 2 ? -0.6 : complexity === 3 ? 0 : complexity === 4 ? 0.35 : 0.6;
  return Math.max(1.5, Math.min(5, base + shift));
}

export interface CalibrateOptions {
  freeFirst: boolean;
  confidenceMargin: number;
  /** average tokens per task used for the cost estimate */
  tokensIn: number;
  tokensOut: number;
}

export const DEFAULT_CALIBRATE: CalibrateOptions = {
  freeFirst: true,
  confidenceMargin: 0.25,
  tokensIn: 5200,
  tokensOut: 900
};

export function calibrate(
qualityFloors: Partial<Record<AgentId, number>>,
opts: CalibrateOptions = DEFAULT_CALIBRATE)
: RouterCell[] {
  const cells: RouterCell[] = [];
  for (const agent of AGENT_LIST) {
    const base = qualityFloors[agent.id] ?? agent.qualityFloor;
    for (const complexity of COMPLEXITIES) {
      const floor = floorFor(agent.id, complexity, base);
      const viable = LAB_MODELS.filter((model) => {
        if (model.availabilityStatus === 'unconfigured' || model.availabilityStatus === 'down') return false;
        return labQuality(model, agent.id) >= floor + opts.confidenceMargin;
      });
      const ranked = [...viable].sort((a, b) => {
        const costA = labCost(a.id, opts.tokensIn, opts.tokensOut);
        const costB = labCost(b.id, opts.tokensIn, opts.tokensOut);
        if (opts.freeFirst && costA === 0 !== (costB === 0)) return costA === 0 ? -1 : 1;
        if (Math.abs(costA - costB) > 0.001) return costA - costB;
        return b.avgLatencyMs > a.avgLatencyMs ? -1 : 1;
      });
      const chosen = ranked[0] ?? labModelForClass('reasoning');
      const quality = labQuality(chosen, agent.id);
      cells.push({
        agentId: agent.id,
        complexity,
        modelId: chosen.id,
        quality,
        costPerTaskCents: labCost(chosen.id, opts.tokensIn, opts.tokensOut),
        confidence: Math.max(0, Math.min(1, (quality - floor) / 1.5)),
        manualOverride: false,
        verified: ranked.length > 0
      });
    }
  }
  return cells;
}

export function cellFor(policy: RouterPolicy, agentId: AgentId, complexity: number): RouterCell | undefined {
  return policy.cells.find((c) => c.agentId === agentId && c.complexity === complexity);
}

export function policyCost(policy: RouterPolicy): number {
  return policy.cells.reduce((s, c) => s + c.costPerTaskCents, 0) / (policy.cells.length || 1);
}

export function freeCellShare(policy: RouterPolicy): number {
  if (!policy.cells.length) return 0;
  const free = policy.cells.filter((c) => c.costPerTaskCents === 0).length;
  return free / policy.cells.length;
}

/* -------------------------------------------------- classifier validation */

export interface ConfusionMatrix {
  /** matrix[trueComplexity - 1][predicted - 1] */
  matrix: number[][];
  accuracy: number;
  /** cents lost to under-routing (escalation) and over-routing (waste) */
  underRouteCostCents: number;
  overRouteCostCents: number;
  total: number;
}

export function confusionMatrix(traces: LiveTrace[]): ConfusionMatrix {
  const matrix = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => 0));
  let correct = 0;
  let under = 0;
  let over = 0;

  traces.forEach((trace, i) => {
    const truth = trace.complexity;
    const drift = rand01(`${trace.id}|drift|${i}`);
    let predicted = truth;
    if (drift > 0.86) predicted = Math.max(1, truth - 1) as 1 | 2 | 3 | 4 | 5;else
    if (drift > 0.78) predicted = Math.min(5, truth + 1) as 1 | 2 | 3 | 4 | 5;
    matrix[truth - 1][predicted - 1] += 1;
    if (predicted === truth) correct += 1;else
    if (predicted < truth) under += trace.costCents * 1.6;else
    over += trace.costCents * 0.55;
  });

  return {
    matrix,
    accuracy: traces.length ? correct / traces.length : 0,
    underRouteCostCents: under,
    overRouteCostCents: over,
    total: traces.length
  };
}

export interface EscalationStat {
  agentId: AgentId;
  escalations: number;
  total: number;
  rate: number;
  extraCostCents: number;
}

export function escalationStats(traces: LiveTrace[]): EscalationStat[] {
  return AGENT_LIST.map((agent) => {
    const own = traces.filter((t) => t.agentId === agent.id);
    const escalated = own.filter((t) => t.escalatedFromModelId);
    return {
      agentId: agent.id,
      escalations: escalated.length,
      total: own.length,
      rate: own.length ? escalated.length / own.length : 0,
      extraCostCents: escalated.reduce((s, t) => s + t.costCents * 0.7, 0)
    };
  }).filter((s) => s.total > 0);
}

/** Cost per accepted task — the only routing metric worth optimising. */
export function costPerAccepted(traces: LiveTrace[]): number {
  const accepted = traces.filter((t) => t.verdict === 'accepted' || t.verdict === 'edited');
  if (!accepted.length) return 0;
  return traces.reduce((s, t) => s + t.costCents, 0) / accepted.length;
}

export function acceptanceRate(traces: LiveTrace[]): number {
  if (!traces.length) return 0;
  return traces.filter((t) => t.verdict === 'accepted').length / traces.length;
}

/* --------------------------------------------------------------- drift   */

export interface DriftAlert {
  agentId: AgentId;
  complexity: number;
  modelId: string;
  successRate: number;
  floor: number;
}

/** Cells whose measured success rate has fallen below their floor. */
export function driftAlerts(policy: RouterPolicy, traces: LiveTrace[]): DriftAlert[] {
  const alerts: DriftAlert[] = [];
  for (const cell of policy.cells) {
    const own = traces.filter(
      (t) => t.agentId === cell.agentId && t.complexity === cell.complexity && t.modelId === cell.modelId
    );
    if (own.length < 8) continue;
    const ok = own.filter((t) => t.verdict === 'accepted' || t.verdict === 'edited').length / own.length;
    const floor = 0.72;
    if (ok < floor) {
      alerts.push({
        agentId: cell.agentId,
        complexity: cell.complexity,
        modelId: cell.modelId,
        successRate: ok,
        floor
      });
    }
  }
  return alerts;
}

/* ----------------------------------------------------------- policy seed */

export function makePolicy(
version: number,
createdAt: number,
cells: RouterCell[],
opts: {isActive: boolean;note: string;sourceExperimentId: string | null;})
: RouterPolicy {
  const avgCost = cells.reduce((s, c) => s + c.costPerTaskCents, 0) / (cells.length || 1);
  return {
    id: `policy_v${version}`,
    version,
    createdAt,
    isActive: opts.isActive,
    cells,
    qualityFloors: AGENT_LIST.reduce(
      (acc, a) => ({ ...acc, [a.id]: a.qualityFloor }),
      {} as Partial<Record<AgentId, number>>
    ),
    escalation: { maxRetries: 1, trigger: 'quality gate fail or user reject' },
    sourceExperimentId: opts.sourceExperimentId,
    costPerAcceptedCents: avgCost * 1.34,
    acceptanceRate: 0.78 + rand01(`policy|${version}`) * 0.1,
    note: opts.note
  };
}

/** The hand-written baseline every calibrated policy is measured against. */
export function baselinePolicy(createdAt: number): RouterPolicy {
  const cells: RouterCell[] = [];
  for (const agent of AGENT_LIST) {
    for (const complexity of COMPLEXITIES) {
      const modelId = agent.internal ?
      labModelForClass('fast').id :
      complexity >= 4 ?
      labModelForClass('reasoning').id :
      complexity === 3 ?
      labModelForClass('balanced').id :
      labModelForClass('fast').id;
      const model = getLabModel(modelId);
      cells.push({
        agentId: agent.id,
        complexity,
        modelId,
        quality: labQuality(model, agent.id),
        costPerTaskCents: labCost(modelId, DEFAULT_CALIBRATE.tokensIn, DEFAULT_CALIBRATE.tokensOut),
        confidence: 0.5,
        manualOverride: true,
        verified: false
      });
    }
  }
  const policy = makePolicy(1, createdAt, cells, {
    isActive: false,
    note: 'Hand-written baseline. Every cell was a guess.',
    sourceExperimentId: null
  });
  policy.acceptanceRate = 0.79;
  return policy;
}

export function randomAnnotator(seed: string): string {
  const names = ['maya', 'jonas', 'priya', 'sam'];
  return names[randInt(seed, 0, names.length - 1)];
}