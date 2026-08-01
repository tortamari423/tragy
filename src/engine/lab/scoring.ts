/**
 * Three-layer scoring.
 *
 * Layer 1 is deterministic and free, and it gates everything else — we never
 * pay a judge model to grade output that failed `tsc`. Layer 2 is the LLM
 * judge, restricted to genuinely subjective dimensions and run pairwise with
 * position swaps. Layer 3 is human + production signal, held elsewhere.
 */

import type { AgentId } from '../types';
import type {
  Dimension,
  GateId,
  GateResult,
  GateStatus,
  LabModel,
  VariantSpec } from
'./types';
import { gauss, pick, rand01 } from './stats';
import { labQuality } from './providers';

export const DIMENSIONS: {
  id: Dimension;
  label: string;
  short: string;
  layer: 'deterministic' | 'judge';
}[] = [
{ id: 'typeSafety', label: 'Type safety', short: 'Types', layer: 'deterministic' },
{ id: 'designAdherence', label: 'Design adherence', short: 'Design', layer: 'judge' },
{ id: 'accessibility', label: 'Accessibility', short: 'A11y', layer: 'deterministic' },
{ id: 'architectureFit', label: 'Architecture fit', short: 'Arch', layer: 'judge' },
{ id: 'reusability', label: 'Reusability', short: 'Reuse', layer: 'judge' },
{ id: 'performance', label: 'Performance', short: 'Perf', layer: 'judge' },
{ id: 'completeness', label: 'Completeness', short: 'Complete', layer: 'deterministic' },
{ id: 'designTaste', label: 'Design taste', short: 'Taste', layer: 'judge' },
{ id: 'instructionFidelity', label: 'Instruction fidelity', short: 'Fidelity', layer: 'judge' }];


export const DIMENSION_LABEL: Record<Dimension, string> = DIMENSIONS.reduce(
  (acc, d) => ({ ...acc, [d.id]: d.label }),
  {} as Record<Dimension, string>
);

export const GATES: {id: GateId;label: string;description: string;}[] = [
{ id: 'schema', label: 'Schema', description: 'Zod parse of the structured output, counting repair attempts.' },
{ id: 'typecheck', label: 'tsc', description: '`tsc --noEmit` in an isolated temp project.' },
{ id: 'lint', label: 'ESLint', description: 'Project ESLint config including jsx-a11y.' },
{ id: 'tokens', label: 'Token linter', description: 'Literal color/spacing/radius values are an automatic fail.' },
{ id: 'imports', label: 'Imports', description: 'Every import resolves to a real file or a dependency in package.json.' },
{ id: 'a11y', label: 'axe-core', description: 'Static a11y pass plus contrast against the active design tokens.' },
{ id: 'dedupe', label: 'Dedupe', description: 'Cosine similarity against the component registry.' },
{ id: 'completeness', label: 'States', description: 'AST assertions for loading, empty, error and responsive handling.' },
{ id: 'determinism', label: 'Determinism', description: 'Same input × 3 at temperature 0 → structural diff must be empty.' }];


export const GATE_LABEL: Record<GateId, string> = GATES.reduce(
  (acc, g) => ({ ...acc, [g.id]: g.label }),
  {} as Record<GateId, string>
);

export const FAILURE_MODES = [
'Hallucinated import: package not in package.json',
'Literal hex color instead of a design token',
'Missing error state in generated component',
'Zod parse failed: output wrapped in prose',
'Near-duplicate of an existing registry component',
'Missing keyboard handler on interactive div',
'Contrast below 4.5:1 against surface token',
'Truncated output — hit max_tokens',
'Non-deterministic output at temperature 0',
'Any type leaked into public props'] as
const;

/* ---------------------------------------------------- layer 1: the gates */

interface GateInput {
  seed: string;
  model: LabModel;
  agentId: AgentId;
  variant: VariantSpec;
  difficulty: number;
}

/**
 * Deterministic gates. Skill (model quality for the role) and configuration
 * (token budget, self-critique, temperature) both move the pass rate, which
 * is exactly what makes the sweep worth running.
 */
export function deriveGates(input: GateInput): GateResult[] {
  const { seed, model, agentId, variant, difficulty } = input;
  const skill = labQuality(model, agentId) / 5;
  const budgetBoost = Math.min(0.12, (variant.contextBudget - 2000) / 100_000);
  const critiqueBoost = variant.selfCritique ? 0.07 : 0;
  const tempPenalty = variant.params.temperature * 0.09;
  const hardness = (difficulty - 1) / 8;
  const base = skill + budgetBoost + critiqueBoost - tempPenalty - hardness;

  const gate = (id: GateId, bias: number, failDetail: string, passDetail: string): GateResult => {
    const roll = rand01(`${seed}|gate|${id}`);
    const threshold = Math.min(0.97, Math.max(0.08, base + bias));
    let status: GateStatus = roll < threshold ? 'pass' : 'fail';
    if (status === 'fail' && roll < threshold + 0.09) status = 'warn';
    return { id, status, detail: status === 'pass' ? passDetail : failDetail };
  };

  const structured = model.supportsStructuredOutput ? 0.18 : -0.22;

  return [
  gate('schema', structured, 'Zod parse failed after 2 repair attempts', 'Parsed on first attempt'),
  gate('typecheck', 0.06, '3 type errors in an isolated tsc project', 'tsc --noEmit clean'),
  gate('lint', 0.1, '2 ESLint errors, 4 warnings', 'ESLint clean'),
  gate('tokens', variant.contextBudget > 6000 ? 0.14 : -0.02, 'Literal #0f172a found in generated JSX', 'All values resolve to tokens'),
  gate('imports', 0.12, 'Import of `react-icons` is not in package.json', 'All imports resolve'),
  gate('a11y', variant.selfCritique ? 0.16 : 0.02, '2 axe violations: label, contrast', 'No axe violations'),
  gate('dedupe', 0.2, '0.94 cosine to an existing registry component', 'No near-duplicate found'),
  gate('completeness', variant.chainOfThought ? 0.14 : 0.0, 'No error state found by AST assertion', 'loading / empty / error / responsive present'),
  gate(
    'determinism',
    variant.params.temperature === 0 ? 0.3 : -0.25,
    'Structural diff across 3 samples is non-empty',
    'Identical structure across 3 samples'
  )];

}

export function gatesPassed(gates: GateResult[]): boolean {
  return gates.every((g) => g.status !== 'fail');
}

export function failedGates(gates: GateResult[]): GateResult[] {
  return gates.filter((g) => g.status === 'fail');
}

/* -------------------------------------------------- layer 2: the judge   */

interface ScoreInput extends GateInput {
  gates: GateResult[];
}

/**
 * Per-dimension 0–5 scores. Deterministic dimensions are pinned to the gate
 * results (a failed tsc cannot score well on type safety); judged dimensions
 * carry judge noise, which is why the UI prefers pairwise comparisons.
 */
export function deriveScores(input: ScoreInput): Record<Dimension, number> {
  const { seed, model, agentId, variant, gates, difficulty } = input;
  const skill = labQuality(model, agentId);
  const gateOf = (id: GateId) => gates.find((g) => g.id === id)?.status ?? 'skip';
  const gateScore = (id: GateId) => gateOf(id) === 'pass' ? 1 : gateOf(id) === 'warn' ? 0.55 : 0.1;

  const hardness = (difficulty - 3) * 0.18;
  const noise = (dim: string, sigma: number) => gauss(`${seed}|dim|${dim}`, 0, sigma);

  const clamp5 = (v: number) => Math.max(0, Math.min(5, Number(v.toFixed(2))));

  const contextBoost = Math.min(0.5, (variant.contextBudget - 2000) / 22_000);
  const fewShotBoost = variant.fewShot === 3 ? 0.42 : variant.fewShot === 1 ? 0.22 : 0;
  const cotBoost = variant.chainOfThought ? 0.3 : 0;
  const critiqueBoost = variant.selfCritique ? 0.26 : 0;
  const tempPenalty = variant.params.temperature * 0.35;
  const orderingBoost = variant.ordering === 'dependency-first' ? 0.12 : 0;

  return {
    typeSafety: clamp5(skill * gateScore('typecheck') + 0.5 - tempPenalty + noise('ts', 0.18)),
    designAdherence: clamp5(
      skill * 0.86 + contextBoost + gateScore('tokens') * 0.6 - hardness + noise('da', 0.42)
    ),
    accessibility: clamp5(skill * 0.7 + gateScore('a11y') * 1.4 + critiqueBoost + noise('a11y', 0.22)),
    architectureFit: clamp5(
      skill * 0.82 + cotBoost + orderingBoost + contextBoost * 0.7 - hardness + noise('af', 0.4)
    ),
    reusability: clamp5(skill * 0.78 + gateScore('dedupe') * 0.9 + noise('re', 0.38)),
    performance: clamp5(skill * 0.74 + 0.6 - hardness * 0.5 + noise('pf', 0.36)),
    completeness: clamp5(skill * 0.7 + gateScore('completeness') * 1.5 + cotBoost + noise('cp', 0.24)),
    designTaste: clamp5(skill * 0.9 + contextBoost * 1.1 - hardness + noise('dt', 0.52)),
    instructionFidelity: clamp5(
      skill * 0.84 + fewShotBoost + critiqueBoost - tempPenalty + noise('if', 0.34)
    )
  };
}

export const COMPOSITE_WEIGHTS: Record<Dimension, number> = {
  typeSafety: 1.2,
  designAdherence: 1.15,
  accessibility: 1.1,
  architectureFit: 1.0,
  reusability: 0.9,
  performance: 0.7,
  completeness: 1.1,
  designTaste: 0.95,
  instructionFidelity: 1.05
};

export function composite(scores: Record<Dimension, number>): number {
  let total = 0;
  let weight = 0;
  for (const d of DIMENSIONS) {
    total += scores[d.id] * COMPOSITE_WEIGHTS[d.id];
    weight += COMPOSITE_WEIGHTS[d.id];
  }
  return Number((total / weight).toFixed(3));
}

export function failureSignature(seed: string, gates: GateResult[]): string | null {
  const failed = failedGates(gates);
  if (!failed.length) return null;
  const primary = failed[0];
  const byGate: Partial<Record<GateId, string>> = {
    schema: 'Zod parse failed: output wrapped in prose',
    typecheck: 'Any type leaked into public props',
    lint: 'Missing keyboard handler on interactive div',
    tokens: 'Literal hex color instead of a design token',
    imports: 'Hallucinated import: package not in package.json',
    a11y: 'Contrast below 4.5:1 against surface token',
    dedupe: 'Near-duplicate of an existing registry component',
    completeness: 'Missing error state in generated component',
    determinism: 'Non-deterministic output at temperature 0'
  };
  return byGate[primary.id] ?? pick(`${seed}|sig`, FAILURE_MODES);
}

/* ------------------------------------------------- judge rationale text  */

const RATIONALE_OPENERS = [
'A resolves every state the brief asks for; B omits the empty state entirely.',
'B reuses the existing registry primitive where A re-implements it inline.',
'A keeps every value on a token; B hard-codes two spacing values.',
'B is tighter on hierarchy, but A is the only one with a keyboard path through the list.',
'A over-abstracts a single-use component; B stays proportionate to the problem.',
'Both satisfy the rubric; the difference is inside the noise band.'] as
const;

export function judgeRationale(seed: string): string {
  return pick(`${seed}|rationale`, RATIONALE_OPENERS);
}