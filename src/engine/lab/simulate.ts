/**
 * Experiment execution engine (simulated).
 *
 * Runs are derived, never stored: the key `hash(experiment, variant, item,
 * repeat)` fully determines the result, which is what makes an interrupted
 * experiment resumable without duplicate spend and every run replayable.
 */

import type { AgentId } from '../types';
import { estimateTokens } from '../format';
import type {
  Dataset,
  DatasetItem,
  Dimension,
  ErrorClass,
  Experiment,
  Judgement,
  LabModel,
  LabRun,
  VariantSpec } from
'./types';
import { getLabModel, labCost, labQuality, nextInChain, tryGetLabModel } from './providers';
import { composite, deriveGates, deriveScores, failureSignature, gatesPassed, judgeRationale, DIMENSIONS } from './scoring';
import type { Interval } from './stats';
import { cohensKappa, gauss, mean, meanCI, percentile, rand01, wilson } from './stats';

export function runKey(experimentId: string, variantKey: string, itemId: string, repeat: number): string {
  return `${experimentId}|${variantKey}|${itemId}|${repeat}`;
}

/* ------------------------------------------------------------- one run   */

const OUTPUT_SHAPES: Record<string, string> = {
  component: `export function DataTable({ rows, loading, error }: DataTableProps) {\n  if (loading) return <TableSkeleton rows={6} />;\n  if (error) return <EmptyState tone="error" title="Could not load rows" />;\n  if (!rows.length) return <EmptyState title="Nothing here yet" />;\n  return (\n    <table className="w-full border-collapse text-sm">…</table>\n  );\n}`,
  programming: `type SortState = { key: keyof Row; dir: 'asc' | 'desc' };\n\nexport function useSortedRows(rows: Row[], sort: SortState) {\n  return useMemo(() => [...rows].sort(compare(sort)), [rows, sort]);\n}`,
  design: `{\n  "layout": "two-column, 280px rail + fluid canvas",\n  "hierarchy": ["title", "filters", "table", "pagination"],\n  "motion": { "enter": "fade-up 200ms", "reduced": "none" }\n}`,
  planner: `{\n  "steps": [\n    { "agent": "design", "output": "layout spec" },\n    { "agent": "component", "output": "DataTable + TableSkeleton" },\n    { "agent": "qualityReview", "output": "rubric report" }\n  ]\n}`,
  qualityReview: `{\n  "scores": { "typeSafety": 4, "designAdherence": 5, "accessibility": 3 },\n  "blocking": ["No keyboard path through the row actions"],\n  "verdict": "changes-requested"\n}`,
  classifier: `{ "complexity": 3, "confidence": 0.81, "markers": ["multi-file", "state"] }`,
  summarizer: `Project brief: an internal analytics console. Design tokens live in index.css; components are token-only and never inline literals.`,
  promptIntelligence: `{\n  "requirements": ["sortable columns", "empty + error states"],\n  "ambiguities": [],\n  "confidence": 0.88\n}`,
  integration: `{ "merged": ["DataTable", "TableSkeleton"], "conflicts": [], "architectureDelta": "+2 components" }`
};

function outputFor(agentId: AgentId, parseOk: boolean, truncated: boolean): string {
  const body = OUTPUT_SHAPES[agentId] ?? OUTPUT_SHAPES.component;
  if (!parseOk) return `Sure! Here is the component you asked for:\n\n\`\`\`tsx\n${body}\n\`\`\``;
  if (truncated) return `${body.slice(0, Math.floor(body.length * 0.62))}…`;
  return body;
}

export function deriveRun(
experiment: Experiment,
variant: VariantSpec,
item: DatasetItem,
repeat: number)
: LabRun {
  const seed = runKey(experiment.id, variant.key, item.id, repeat);
  const requested = getLabModel(variant.modelId);

  /* free tiers run out — the substitution is recorded so results stay
     attributable to the model that actually served the call */
  const quotaRoll = rand01(`${seed}|quota`);
  let model: LabModel = requested;
  let fallbackFromModelId: string | null = null;
  if (requested.isFree && quotaRoll < 0.055) {
    const nextId = nextInChain(experiment.agentId, requested.id);
    const next = nextId ? tryGetLabModel(nextId) : undefined;
    if (next) {
      fallbackFromModelId = requested.id;
      model = next;
    }
  }

  const errorRoll = rand01(`${seed}|err`);
  let error: ErrorClass | null = null;
  if (model.availabilityStatus === 'degraded' && errorRoll < 0.04) error = 'overloaded';else
  if (errorRoll > 0.988) error = 'timeout';

  const skill = labQuality(model, experiment.agentId);
  const promptTokens = Math.round(
    variant.contextBudget * (0.62 + rand01(`${seed}|ctx`) * 0.34) +
    estimateTokens(item.input) +
    variant.fewShot * 420
  );
  const cachedTokens = model.supportsPromptCache ? Math.round(promptTokens * 0.42) : 0;
  const baseOut = variant.chainOfThought ? 1400 : 720;
  const tokensOut = Math.max(
    64,
    Math.round(
      gauss(`${seed}|out`, baseOut + item.difficulty * 90 + (variant.selfCritique ? 260 : 0), 140)
    )
  );
  const truncated = tokensOut >= variant.params.maxTokens;
  const finalOut = Math.min(tokensOut, variant.params.maxTokens);

  const ttftMs = Math.max(28, Math.round(gauss(`${seed}|ttft`, model.ttftMs, model.ttftMs * 0.22)));
  const latencyMs = Math.max(
    ttftMs + 40,
    Math.round(ttftMs + finalOut / model.tokensPerSec * 1000 * (variant.chainOfThought ? 1.35 : 1))
  );

  const costCents = labCost(model.id, promptTokens - cachedTokens, finalOut);

  const structuredBonus = model.supportsStructuredOutput ? 0.16 : -0.3;
  const parseRoll = rand01(`${seed}|parse`);
  const parseThreshold = Math.min(0.995, skill / 5 + structuredBonus + (variant.fewShot ? 0.06 : 0));
  const repairUsed = parseRoll > parseThreshold && parseRoll < parseThreshold + 0.08;
  const parseOk = error === null && (parseRoll <= parseThreshold || repairUsed);

  const gates = deriveGates({
    seed,
    model,
    agentId: experiment.agentId,
    variant,
    difficulty: item.difficulty
  });
  if (!parseOk) gates[0] = { id: 'schema', status: 'fail', detail: 'Zod parse failed after 2 repair attempts' };

  const scores = deriveScores({
    seed,
    model,
    agentId: experiment.agentId,
    variant,
    difficulty: item.difficulty,
    gates
  });
  if (!parseOk) {
    for (const d of DIMENSIONS) scores[d.id] = Math.min(scores[d.id], 1.2);
  }

  return {
    id: `run_${seed}`,
    experimentId: experiment.id,
    variantKey: variant.key,
    itemId: item.id,
    repeatIndex: repeat,
    modelId: model.id,
    promptVersionId: variant.promptVersionId,
    output: outputFor(experiment.agentId, parseOk, truncated),
    parseOk,
    repairUsed,
    tokensIn: promptTokens,
    tokensOut: finalOut,
    cachedTokens,
    costCents,
    ttftMs,
    latencyMs,
    finishReason: error ? 'error' : truncated ? 'length' : 'stop',
    error,
    fallbackFromModelId,
    gates,
    gatesPassed: gatesPassed(gates),
    scores,
    composite: parseOk ? composite(scores) : 0,
    failureSignature: parseOk ? failureSignature(seed, gates) : 'Zod parse failed: output wrapped in prose'
  };
}

/** All runs, item-major so the progress grid fills row by row. */
export function deriveRuns(experiment: Experiment, items: DatasetItem[]): LabRun[] {
  const out: LabRun[] = [];
  for (const item of items) {
    for (let repeat = 0; repeat < experiment.repeats; repeat += 1) {
      for (const variant of experiment.variants) {
        out.push(deriveRun(experiment, variant, item, repeat));
      }
    }
  }
  return out;
}

export function totalRunCount(experiment: Experiment, itemCount: number): number {
  return itemCount * experiment.repeats * experiment.variants.length;
}

/** Only the runs the experiment has actually completed so far. */
export function completedRuns(experiment: Experiment, runs: LabRun[]): LabRun[] {
  if (experiment.status === 'done') return runs;
  return runs.slice(0, Math.min(runs.length, experiment.completedRuns));
}

/* ---------------------------------------------------------- aggregation */

export interface VariantSummary {
  variant: VariantSpec;
  model: LabModel;
  n: number;
  runs: LabRun[];
  composite: Interval;
  dims: Record<Dimension, Interval>;
  parseRate: Interval;
  gatePassRate: Interval;
  costCents: number;
  costPer1kTasksCents: number;
  ttftMs: number;
  p50: number;
  p95: number;
  tokensIn: number;
  tokensOut: number;
  winRate: number;
  fallbackCount: number;
  isFreeToRun: boolean;
}

export function summarize(experiment: Experiment, runs: LabRun[]): VariantSummary[] {
  const summaries = experiment.variants.map((variant): VariantSummary => {
    const own = runs.filter((r) => r.variantKey === variant.key);
    const model = getLabModel(variant.modelId);
    const composites = own.map((r) => r.composite);
    const dims = {} as Record<Dimension, Interval>;
    for (const d of DIMENSIONS) {
      dims[d.id] = meanCI(own.map((r) => r.scores[d.id]));
    }
    const cost = own.reduce((s, r) => s + r.costCents, 0);
    return {
      variant,
      model,
      n: own.length,
      runs: own,
      composite: meanCI(composites),
      dims,
      parseRate: wilson(own.filter((r) => r.parseOk).length, own.length),
      gatePassRate: wilson(own.filter((r) => r.gatesPassed).length, own.length),
      costCents: cost,
      costPer1kTasksCents: own.length ? cost / own.length * 1000 : 0,
      ttftMs: mean(own.map((r) => r.ttftMs)),
      p50: percentile(own.map((r) => r.latencyMs), 50),
      p95: percentile(own.map((r) => r.latencyMs), 95),
      tokensIn: own.reduce((s, r) => s + r.tokensIn, 0),
      tokensOut: own.reduce((s, r) => s + r.tokensOut, 0),
      winRate: 0,
      fallbackCount: own.filter((r) => r.fallbackFromModelId).length,
      isFreeToRun: model.tier === 'free' || model.tier === 'local'
    };
  });

  /* pairwise win rate against every other variant on shared items */
  for (const s of summaries) {
    let wins = 0;
    let total = 0;
    for (const other of summaries) {
      if (other.variant.key === s.variant.key) continue;
      for (const run of s.runs) {
        const rival = other.runs.find((r) => r.itemId === run.itemId && r.repeatIndex === run.repeatIndex);
        if (!rival) continue;
        total += 1;
        if (run.composite > rival.composite + 0.05) wins += 1;else
        if (Math.abs(run.composite - rival.composite) <= 0.05) wins += 0.5;
      }
    }
    s.winRate = total ? wins / total : 0;
  }

  return summaries;
}

/* -------------------------------------------------------------- pairwise */

export interface PairCell {
  a: string;
  b: string;
  winRate: number;
  n: number;
  inconsistency: number;
}

export function pairwiseMatrix(summaries: VariantSummary[]): PairCell[] {
  const cells: PairCell[] = [];
  for (const a of summaries) {
    for (const b of summaries) {
      if (a.variant.key === b.variant.key) continue;
      let wins = 0;
      let n = 0;
      let inconsistent = 0;
      for (const run of a.runs) {
        const rival = b.runs.find((r) => r.itemId === run.itemId && r.repeatIndex === run.repeatIndex);
        if (!rival) continue;
        n += 1;
        const delta = run.composite - rival.composite;
        if (delta > 0.05) wins += 1;else
        if (Math.abs(delta) <= 0.05) wins += 0.5;
        /* position swap disagreement grows as the gap shrinks */
        if (rand01(`${run.id}|swap`) < 0.06 + Math.max(0, 0.24 - Math.abs(delta) * 0.5)) inconsistent += 1;
      }
      cells.push({
        a: a.variant.key,
        b: b.variant.key,
        winRate: n ? wins / n : 0,
        n,
        inconsistency: n ? inconsistent / n : 0
      });
    }
  }
  return cells;
}

export function deriveJudgements(
experiment: Experiment,
summaries: VariantSummary[],
limit = 60)
: Judgement[] {
  const [a, b] = summaries;
  if (!a || !b) return [];
  const out: Judgement[] = [];
  for (const run of a.runs) {
    const rival = b.runs.find((r) => r.itemId === run.itemId && r.repeatIndex === run.repeatIndex);
    if (!rival) continue;
    const delta = run.composite - rival.composite;
    const swapped = rand01(`${run.id}|pos`) < 0.5;
    const inconsistent = rand01(`${run.id}|inc`) < 0.06 + Math.max(0, 0.22 - Math.abs(delta) * 0.5);
    out.push({
      id: `judge_${run.id}`,
      runAId: run.id,
      runBId: rival.id,
      judgeModelId: experiment.judge.judgeModelId,
      winner: Math.abs(delta) <= 0.08 ? 'tie' : delta > 0 ? 'a' : 'b',
      margin: Number(Math.abs(delta).toFixed(2)),
      positionSwapped: swapped,
      consistent: !inconsistent,
      rationale: judgeRationale(run.id)
    });
    if (out.length >= limit) break;
  }
  return out;
}

export function positionInconsistencyRate(judgements: Judgement[]): number {
  if (!judgements.length) return 0;
  return judgements.filter((j) => !j.consistent).length / judgements.length;
}

export function judgeHumanKappa(
judgements: Judgement[],
annotations: {runAId: string;runBId: string;verdict: string;}[])
: {kappa: number;n: number;} {
  const pairs: {judge: string;human: string;}[] = [];
  for (const ann of annotations) {
    const j = judgements.find((x) => x.runAId === ann.runAId && x.runBId === ann.runBId);
    if (!j) continue;
    pairs.push({ judge: j.winner, human: ann.verdict === 'both_bad' ? 'tie' : ann.verdict });
  }
  return { kappa: cohensKappa(pairs), n: pairs.length };
}

/* ------------------------------------------------------ failure clusters */

export interface FailureCluster {
  signature: string;
  count: number;
  variants: Record<string, number>;
  exampleRunIds: string[];
}

export function failureClusters(runs: LabRun[]): FailureCluster[] {
  const map = new Map<string, FailureCluster>();
  for (const run of runs) {
    if (!run.failureSignature) continue;
    const existing = map.get(run.failureSignature) ?? {
      signature: run.failureSignature,
      count: 0,
      variants: {} as Record<string, number>,
      exampleRunIds: []
    };
    existing.count += 1;
    existing.variants[run.variantKey] = (existing.variants[run.variantKey] ?? 0) + 1;
    if (existing.exampleRunIds.length < 4) existing.exampleRunIds.push(run.id);
    map.set(run.failureSignature, existing);
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}

/* ------------------------------------------------------------- preflight */

export interface Preflight {
  totalRuns: number;
  estimatedCostCents: number;
  paidRuns: number;
  estimatedMinutes: number;
  quotaWarnings: string[];
  freeOnlySafe: boolean;
}

export function preflight(experiment: Experiment, items: DatasetItem[]): Preflight {
  const total = totalRunCount(experiment, items.length);
  let cost = 0;
  let paidRuns = 0;
  let seconds = 0;
  const warnings: string[] = [];

  for (const variant of experiment.variants) {
    const model = getLabModel(variant.modelId);
    const perVariant = items.length * experiment.repeats;
    const tokensIn = variant.contextBudget * 0.8 + variant.fewShot * 420;
    const tokensOut = variant.chainOfThought ? 1400 : 720;
    cost += labCost(model.id, tokensIn, tokensOut) * perVariant;
    if (model.tier !== 'free' && model.tier !== 'local') paidRuns += perVariant;
    seconds += (model.ttftMs + tokensOut / model.tokensPerSec * 1000) / 1000 * perVariant;
    if (model.freeRpd && perVariant > model.freeRpd * 0.6) {
      warnings.push(
        `${model.displayName}: ${perVariant} calls uses ${Math.round(
          perVariant / model.freeRpd * 100
        )}% of today's free daily quota.`
      );
    }
    if (model.trainsOnData) {
      warnings.push(`${model.displayName}: free-tier inputs may be used for training.`);
    }
  }

  /* bounded concurrency of 4 per provider */
  const minutes = Math.max(1, Math.round(seconds / 4 / 60));

  return {
    totalRuns: total,
    estimatedCostCents: cost,
    paidRuns,
    estimatedMinutes: minutes,
    quotaWarnings: warnings,
    freeOnlySafe: paidRuns === 0
  };
}

export function datasetItemsFor(items: DatasetItem[], dataset: Dataset | undefined): DatasetItem[] {
  if (!dataset) return [];
  return items.filter((i) => i.datasetId === dataset.id);
}