/**
 * Seed content for the Lab: prompt versions, golden datasets, a handful of
 * finished experiments, a router policy lineage, live production traces and
 * the human labels the judge is calibrated against.
 *
 * Everything is generated deterministically so the numbers on screen are
 * always internally consistent.
 */

import type { AgentId } from '../types';
import { AGENT_LIST } from '../agents';
import { estimateTokens } from '../format';
import type {
  Annotation,
  Canary,
  Dataset,
  DatasetItem,
  Experiment,
  LiveTrace,
  PromptParams,
  PromptVersion,
  RouterPolicy,
  UserVerdict,
  VariantSpec } from
'./types';
import { chainFor, getLabModel } from './providers';
import { pick, rand01, randInt } from './stats';
import { baselinePolicy, calibrate, makePolicy, randomAnnotator } from './routerLab';
import { deriveJudgements, deriveRuns, summarize } from './simulate';

const DAY = 86_400_000;
export const NOW = Date.UTC(2026, 6, 31, 9, 0, 0);

const defaultParams: PromptParams = {
  temperature: 0.2,
  topP: 1,
  maxTokens: 2048,
  stop: [],
  seed: 7,
  reasoningEffort: 'none',
  thinkingBudget: 0
};

/* ---------------------------------------------------------- prompts      */

const TEMPLATES: Record<AgentId, string> = {
  promptIntelligence: `You extract requirements from a product request.

## Rules
- Never invent a requirement the user did not state.
- If confidence < 0.7, return a clarifying question instead of a guess.

## Context
{{projectBrief}}

## Request
{{userPrompt}}

Return JSON matching RequirementSchema.`,
  planner: `You produce the work breakdown for a build request.

## Constraints
- Every step names exactly one agent and one output artifact.
- Steps that can run in parallel must declare no dependency.

## Context
{{projectBrief}}
{{architecture}}

## Request
{{userPrompt}}

Return JSON matching PlanSchema.`,
  design: `You own the UX concept for this surface.

## Design tokens (authoritative — never emit a literal value)
{{designTokens}}

## Context
{{projectBrief}}

## Request
{{userPrompt}}

Return JSON matching DesignSpecSchema: layout, hierarchy, states, motion.`,
  component: `You write one React component against the project's design system.

## Hard rules
- Tokens only. A literal color, spacing or radius value is a failure.
- Handle loading, empty, error and responsive.
- Reuse a registry component if cosine similarity > 0.9.

## Registry
{{componentRegistry}}

## Design spec
{{designSpec}}

## Request
{{userPrompt}}

Return TSX in a single fenced block, then JSON matching ComponentMetaSchema.`,
  programming: `You implement types, state and data flow for the requested feature.

## Rules
- No \`any\`. Public props are fully typed.
- Every async path has a loading and an error branch.

## Source context
{{sourceFiles}}

## Request
{{userPrompt}}

Return TSX/TS files as a JSON array matching FilesSchema.`,
  integration: `You merge agent outputs into a coherent change set.

## Rules
- Resolve registry conflicts in favour of the existing component.
- Update architecture.md with the delta, nothing more.

## Inputs
{{agentOutputs}}

Return JSON matching IntegrationSchema.`,
  qualityReview: `You score the artifact against the rubric and block delivery below the floor.

## Rubric (0–5 each)
{{rubric}}

## Design tokens
{{designTokens}}

## Artifact
{{artifact}}

Return JSON matching QualityReportSchema: scores, blocking[], verdict.`,
  summarizer: `Distil the following into a ≤600 token project brief. Preserve
constraints and naming exactly; drop narrative.

{{documents}}`,
  classifier: `Classify the complexity of this request on a 1–5 scale.

1 = single text answer, 5 = multi-file feature with new architecture.

Request: {{userPrompt}}
File count: {{fileCount}}

Return JSON: { "complexity": number, "confidence": number, "markers": string[] }`
};

function promptVersionsFor(agentId: AgentId): PromptVersion[] {
  const template = TEMPLATES[agentId];
  const variables = Array.from(template.matchAll(/{{(\w+)}}/g)).map((mm) => mm[1]);
  const base = {
    agentId,
    template,
    variables,
    outputSchema: `${agentId}Schema`,
    createdBy: 'maya',
    tokenCount: estimateTokens(template, 'prose')
  };
  const v1: PromptVersion = {
    ...base,
    id: `pv_${agentId}_1`,
    version: 1,
    params: { ...defaultParams, temperature: 0.7 },
    notes: 'Initial hand-written prompt. Never measured.',
    parentVersionId: null,
    status: 'archived',
    createdAt: NOW - 34 * DAY
  };
  const v2: PromptVersion = {
    ...base,
    id: `pv_${agentId}_2`,
    version: 2,
    params: { ...defaultParams },
    notes: 'Temperature dropped to 0.2 and negative constraints moved above the context block.',
    parentVersionId: v1.id,
    status: 'champion',
    createdAt: NOW - 12 * DAY
  };
  const v3: PromptVersion = {
    ...base,
    id: `pv_${agentId}_3`,
    version: 3,
    template: `${template}\n\n## Self-critique\nBefore returning, re-read your output against the hard rules and fix any violation silently.`,
    tokenCount: estimateTokens(template, 'prose') + 34,
    params: { ...defaultParams, temperature: 0 },
    notes: 'Adds a self-critique pass. Candidate — awaiting a passing regression run.',
    parentVersionId: v2.id,
    status: 'candidate',
    createdAt: NOW - 3 * DAY
  };
  return agentId === 'component' || agentId === 'design' || agentId === 'programming' ?
  [v1, v2, v3] :
  [v1, v2];
}

export const SEED_PROMPT_VERSIONS: PromptVersion[] = AGENT_LIST.flatMap((a) => promptVersionsFor(a.id));

export function championFor(versions: PromptVersion[], agentId: AgentId): PromptVersion | undefined {
  return versions.find((v) => v.agentId === agentId && v.status === 'champion');
}

/* --------------------------------------------------------- datasets      */

const ITEM_POOL: Record<AgentId, string[]> = {
  promptIntelligence: [
  'Add a way for users to export the report',
  'Make the dashboard faster',
  'We need SSO, probably Okta',
  'Redesign onboarding so it feels less heavy',
  'Add filters to the table like the old admin had'],

  planner: [
  'Build a billing settings page with plan switching and invoices',
  'Add a team invitations flow with roles',
  'Ship a public status page fed by our incidents API',
  'Introduce a saved-views system across all tables',
  'Add a dark mode toggle that persists per user'],

  design: [
  'Design an empty state for the projects list',
  'Lay out a three-pane inbox with a preview rail',
  'Design a pricing comparison for four tiers',
  'Rework the settings nav for 30+ sections',
  'Design an inline diff view for prompt versions'],

  component: [
  'A sortable data table with sticky header and row selection',
  'A combobox with async search and keyboard nav',
  'A file dropzone with progress and per-file errors',
  'A date range picker with presets',
  'A toast stack with pause-on-hover',
  'A virtualized list with a sticky group header',
  'A segmented control with a sliding indicator'],

  programming: [
  'Add optimistic updates to the comment thread',
  'Type the API client from the OpenAPI schema',
  'Add cursor pagination to the activity feed',
  'Move filter state into the URL',
  'Add retry with backoff to the upload queue'],

  integration: [
  'Merge the design spec and component output for the invoices page',
  'Resolve a duplicate Button implementation',
  'Fold three agent outputs into one change set',
  'Update architecture.md after adding the router module'],

  qualityReview: [
  'Review a component that inlines two hex colors',
  'Review a form with no error state',
  'Review a table missing keyboard navigation',
  'Review a hook with an any-typed return',
  'Review a page with a 6.2s LCP'],

  summarizer: [
  'Distil a 9k-token architecture doc',
  'Distil three design docs into one brief',
  'Summarize a 40-message design debate',
  'Compress a changelog spanning 6 releases'],

  classifier: [
  'Fix the typo in the footer',
  'Add a chart to the dashboard',
  'Rebuild the entire onboarding flow with a new data model',
  'Change the primary button color',
  'Add multi-tenant workspaces']

};

const TAG_POOL = ['states', 'a11y', 'tokens', 'async', 'keyboard', 'perf', 'edge-case', 'regression'];

export const SEED_DATASETS: Dataset[] = AGENT_LIST.flatMap((agent) => {
  const golden: Dataset = {
    id: `ds_${agent.id}_golden`,
    agentId: agent.id,
    name: `${agent.name} — golden`,
    description: 'Frozen reference set. Every promotion runs against this.',
    kind: 'golden',
    createdAt: NOW - 26 * DAY
  };
  const extra: Dataset[] =
  agent.id === 'component' ?
  [
  {
    id: 'ds_component_adversarial',
    agentId: 'component',
    name: 'Component — adversarial',
    description: 'Prompts that historically produced hallucinated imports or literal values.',
    kind: 'adversarial',
    createdAt: NOW - 9 * DAY
  },
  {
    id: 'ds_component_live',
    agentId: 'component',
    name: 'Component — captured from live',
    description: 'Sampled from rejected production traces, PII scrubbed.',
    kind: 'live_sample',
    createdAt: NOW - 4 * DAY
  }] :

  agent.id === 'design' ?
  [
  {
    id: 'ds_design_regression',
    agentId: 'design',
    name: 'Design — regression',
    description: 'Runs nightly on free models against the active champion.',
    kind: 'regression',
    createdAt: NOW - 11 * DAY
  }] :

  [];
  return [golden, ...extra];
});

function itemsForDataset(dataset: Dataset, count: number): DatasetItem[] {
  const pool = ITEM_POOL[dataset.agentId];
  return Array.from({ length: count }, (_, i): DatasetItem => {
    const seed = `${dataset.id}|${i}`;
    const stem = pool[i % pool.length];
    const suffix =
    i < pool.length ?
    '' :
    ` (${pick(seed, ['dense layout', 'mobile-first', 'RTL', 'empty data', '10k rows', 'offline', 'multi-select', 'nested groups'])})`;
    const difficulty = 1 + randInt(seed, 0, 100) % 5 as 1 | 2 | 3 | 4 | 5;
    const tagCount = 1 + i % 3;
    const tags = Array.from({ length: tagCount }, (_, t) => TAG_POOL[(i + t * 3) % TAG_POOL.length]);
    return {
      id: `item_${dataset.id}_${i}`,
      datasetId: dataset.id,
      input: `${stem}${suffix}`,
      contextBundle: `brief(${480 + randInt(`${seed}|c`, 0, 220)}t) · registry(${randInt(`${seed}|r`, 3, 18)}) · files(${randInt(`${seed}|f`, 0, 9)})`,
      expected:
      dataset.kind === 'golden' && i % 3 === 0 ?
      'Must include loading, empty and error states and stay on tokens.' :
      null,
      tags,
      difficulty,
      source:
      dataset.kind === 'live_sample' ?
      'live_capture' :
      dataset.kind === 'synthetic' ?
      'synthetic' :
      i % 7 === 0 ?
      'playground' :
      'authored',
      isFrozen: dataset.kind === 'golden' || dataset.kind === 'regression'
    };
  });
}

export const SEED_DATASET_ITEMS: DatasetItem[] = SEED_DATASETS.flatMap((d) =>
itemsForDataset(d, d.kind === 'golden' ? 42 : d.kind === 'adversarial' ? 24 : 18)
);

/* ------------------------------------------------------- experiments     */

function variant(
key: string,
label: string,
modelId: string,
promptVersionId: string,
overrides: Partial<VariantSpec> = {})
: VariantSpec {
  return {
    key,
    label,
    modelId,
    promptVersionId,
    params: { ...defaultParams },
    contextBudget: 6000,
    fewShot: 1,
    chainOfThought: false,
    selfCritique: false,
    ordering: 'relevance-first',
    ...overrides
  };
}

export const SEED_EXPERIMENTS: Experiment[] = [
{
  id: 'exp_component_frontier',
  name: 'Component: can a free model replace Sonnet?',
  hypothesis:
  'A free-tier coding model reaches within 0.3 composite of Claude Sonnet 4.5 on the component golden set, at zero cost.',
  agentId: 'component',
  datasetId: 'ds_component_golden',
  variants: [
  variant('A', 'Sonnet 4.5 (champion)', 'anthropic/claude-sonnet-4.5', 'pv_component_2'),
  variant('B', 'Qwen3 Coder :free', 'openrouter/qwen3-coder:free', 'pv_component_2'),
  variant('C', 'Kimi K2 (Groq, free)', 'groq/kimi-k2:free', 'pv_component_2'),
  variant('D', 'Haiku 4.5', 'anthropic/claude-haiku-4.5', 'pv_component_2')],

  judge: {
    mode: 'pairwise',
    judgeModelId: 'google/gemini-2.5-flash:free',
    positionSwap: true,
    kappaThreshold: 0.6
  },
  repeats: 3,
  status: 'done',
  freeOnly: false,
  costCeilingCents: 400,
  createdAt: NOW - 8 * DAY,
  finishedAt: NOW - 8 * DAY + 41 * 60_000,
  completedRuns: 42 * 3 * 4,
  pauseReason: null
},
{
  id: 'exp_component_fewshot',
  name: 'Component: few-shot count screening',
  hypothesis:
  'Going from 0 to 3 few-shot examples improves instruction fidelity by more than 0.5 with no cost penalty worth caring about.',
  agentId: 'component',
  datasetId: 'ds_component_golden',
  variants: [
  variant('A', '0-shot', 'groq/kimi-k2:free', 'pv_component_2', { fewShot: 0 }),
  variant('B', '1-shot', 'groq/kimi-k2:free', 'pv_component_2', { fewShot: 1 }),
  variant('C', '3-shot', 'groq/kimi-k2:free', 'pv_component_2', { fewShot: 3 })],

  judge: {
    mode: 'pairwise',
    judgeModelId: 'google/gemini-2.5-flash:free',
    positionSwap: true,
    kappaThreshold: 0.6
  },
  repeats: 2,
  status: 'done',
  freeOnly: true,
  costCeilingCents: 0,
  createdAt: NOW - 5 * DAY,
  finishedAt: NOW - 5 * DAY + 18 * 60_000,
  completedRuns: 42 * 2 * 3,
  pauseReason: null
},
{
  id: 'exp_design_context',
  name: 'Design: context budget sweep',
  hypothesis:
  '12k of context buys nothing over 6k for the Design agent once the brief is distilled.',
  agentId: 'design',
  datasetId: 'ds_design_regression',
  variants: [
  variant('A', '2k budget', 'google/gemini-2.5-flash:free', 'pv_design_2', { contextBudget: 2000 }),
  variant('B', '6k budget', 'google/gemini-2.5-flash:free', 'pv_design_2', { contextBudget: 6000 }),
  variant('C', '12k budget', 'google/gemini-2.5-flash:free', 'pv_design_2', { contextBudget: 12_000 })],

  judge: {
    mode: 'pairwise',
    judgeModelId: 'github/o4-mini:free',
    positionSwap: true,
    kappaThreshold: 0.6
  },
  repeats: 2,
  status: 'running',
  freeOnly: true,
  costCeilingCents: 0,
  createdAt: NOW - 40 * 60_000,
  finishedAt: null,
  completedRuns: 58,
  pauseReason: null
},
{
  id: 'exp_planner_reasoning',
  name: 'Planner: reasoning effort vs cost',
  hypothesis:
  'o4-mini at low reasoning effort matches Gemini 2.5 Pro on plan quality for complexity ≤ 3.',
  agentId: 'planner',
  datasetId: 'ds_planner_golden',
  variants: [
  variant('A', 'o4-mini low', 'github/o4-mini:free', 'pv_planner_2', {
    params: { ...defaultParams, reasoningEffort: 'low' },
    chainOfThought: true
  }),
  variant('B', 'Gemini 2.5 Pro', 'google/gemini-2.5-pro', 'pv_planner_2', { chainOfThought: true })],

  judge: {
    mode: 'pairwise',
    judgeModelId: 'google/gemini-2.5-flash:free',
    positionSwap: true,
    kappaThreshold: 0.6
  },
  repeats: 3,
  status: 'draft',
  freeOnly: false,
  costCeilingCents: 250,
  createdAt: NOW - 2 * 3600_000,
  finishedAt: null,
  completedRuns: 0,
  pauseReason: null
}];


/* ------------------------------------------------------- human labels    */

/** Human labels on the flagship experiment — the judge calibration set. */
export function seedAnnotations(): Annotation[] {
  const experiment = SEED_EXPERIMENTS[0];
  const items = SEED_DATASET_ITEMS.filter((i) => i.datasetId === experiment.datasetId);
  const runs = deriveRuns(experiment, items.slice(0, 20));
  const summaries = summarize(experiment, runs);
  const judgements = deriveJudgements(experiment, summaries, 60);
  return judgements.slice(0, 52).map((j, i): Annotation => {
    const seed = `${j.id}|human`;
    const agrees = rand01(seed) < 0.74;
    const verdict = agrees ?
    j.winner :
    pick(`${seed}|alt`, ['a', 'b', 'tie', 'both_bad'] as const) as Annotation['verdict'];
    return {
      id: `ann_${i}`,
      runAId: j.runAId,
      runBId: j.runBId,
      verdict,
      annotator: randomAnnotator(seed),
      comment: agrees ? '' : 'Judge missed the missing empty state.',
      createdAt: NOW - (52 - i) * 3600_000,
      judgeVerdict: j.winner
    };
  });
}

/* --------------------------------------------------------- live traces   */

const VERDICTS: UserVerdict[] = ['accepted', 'accepted', 'accepted', 'edited', 'edited', 'rejected', 'reverted'];

export function seedLiveTraces(now = NOW, count = 480): LiveTrace[] {
  const traces: LiveTrace[] = [];
  for (let i = 0; i < count; i += 1) {
    const seed = `trace|${i}`;
    const agent = AGENT_LIST[randInt(`${seed}|a`, 0, AGENT_LIST.length - 1)];
    const chain = chainFor(agent.id);
    const modelId = chain[randInt(`${seed}|m`, 0, Math.min(1, chain.length - 1))];
    const model = getLabModel(modelId);
    const complexity = 1 + randInt(`${seed}|c`, 0, 100) % 5 as 1 | 2 | 3 | 4 | 5;
    const verdict = VERDICTS[randInt(`${seed}|v`, 0, VERDICTS.length - 1)];
    const cacheHit = rand01(`${seed}|cache`) < 0.31;
    const tokensIn = randInt(`${seed}|ti`, 1800, 11_000);
    const tokensOut = randInt(`${seed}|to`, 240, 1900);
    const escalated = rand01(`${seed}|esc`) < 0.09;
    const errorRoll = rand01(`${seed}|err`);
    traces.push({
      id: `lt_${i}`,
      ts: now - Math.floor(rand01(`${seed}|t`) * 14 * DAY),
      agentId: agent.id,
      modelId,
      promptVersionId: `pv_${agent.id}_2`,
      tokensIn,
      tokensOut,
      costCents: cacheHit ?
      0 :
      (tokensIn / 1e6 * model.inputCostPerMTok + tokensOut / 1e6 * model.outputCostPerMTok) * 100,
      latencyMs: Math.round(model.ttftMs + tokensOut / model.tokensPerSec * 1000),
      cacheHit,
      verdict,
      editDistance: verdict === 'edited' ? randInt(`${seed}|ed`, 12, 340) : 0,
      escalatedFromModelId: escalated ? modelId : null,
      sampledForDataset: verdict === 'rejected' && rand01(`${seed}|s`) < 0.6,
      errorClass:
      errorRoll > 0.965 ?
      pick(`${seed}|ec`, ['rate_limit', 'quota_exhausted', 'overloaded', 'timeout'] as const) :
      null,
      complexity
    });
  }
  return traces.sort((a, b) => b.ts - a.ts);
}

/* ------------------------------------------------------------- policies  */

export function seedPolicies(now = NOW): RouterPolicy[] {
  const base = baselinePolicy(now - 30 * DAY);
  const calibrated = makePolicy(2, now - 6 * DAY, calibrate({}), {
    isActive: true,
    note: 'Derived from the capability frontier of exp_component_frontier and the nightly sweeps.',
    sourceExperimentId: 'exp_component_frontier'
  });
  calibrated.acceptanceRate = 0.81;
  calibrated.costPerAcceptedCents = base.costPerAcceptedCents * 0.52;
  const proposed = makePolicy(
    3,
    now - 2 * 3600_000,
    calibrate({}, { freeFirst: true, confidenceMargin: 0.1, tokensIn: 5200, tokensOut: 900 }),
    {
      isActive: false,
      note: 'Proposed: lower confidence margin pushes two more cells onto free tiers. Unverified.',
      sourceExperimentId: 'exp_component_fewshot'
    }
  );
  proposed.acceptanceRate = 0.79;
  proposed.costPerAcceptedCents = base.costPerAcceptedCents * 0.44;
  return [base, calibrated, proposed];
}

/* --------------------------------------------------------------- canary  */

export function seedCanaries(now = NOW): Canary[] {
  return [
  {
    id: 'canary_component',
    agentId: 'component',
    label: 'Kimi K2 :free vs Sonnet 4.5',
    championModelId: 'anthropic/claude-sonnet-4.5',
    candidateModelId: 'groq/kimi-k2:free',
    trafficPct: 10,
    status: 'running',
    sampleSize: 214,
    minSample: 384,
    startedAt: now - 3 * DAY,
    haltReason: null,
    guardrails: [
    { id: 'parse', label: 'Parse failure rate', limit: '+2pp', championValue: 2.1, candidateValue: 3.4, unit: '%', breached: false },
    { id: 'reject', label: 'User rejection rate', limit: '+5pp', championValue: 8.4, candidateValue: 11.9, unit: '%', breached: false },
    { id: 'p95', label: 'p95 latency', limit: '+50%', championValue: 4200, candidateValue: 1900, unit: 'ms', breached: false },
    { id: 'cost', label: 'Cost / accepted task', limit: '+20%', championValue: 1.9, candidateValue: 0, unit: '$', breached: false }]

  },
  {
    id: 'canary_summarizer',
    agentId: 'summarizer',
    label: 'Local Qwen vs Gemini Flash',
    championModelId: 'google/gemini-2.5-flash:free',
    candidateModelId: 'ollama/qwen2.5-coder-14b',
    trafficPct: 25,
    status: 'halted',
    sampleSize: 96,
    minSample: 384,
    startedAt: now - 6 * DAY,
    haltReason: 'Guardrail breach: user rejection rate +7.2pp over champion.',
    guardrails: [
    { id: 'parse', label: 'Parse failure rate', limit: '+2pp', championValue: 1.2, candidateValue: 2.0, unit: '%', breached: false },
    { id: 'reject', label: 'User rejection rate', limit: '+5pp', championValue: 6.1, candidateValue: 13.3, unit: '%', breached: true },
    { id: 'p95', label: 'p95 latency', limit: '+50%', championValue: 1400, candidateValue: 3100, unit: 'ms', breached: true },
    { id: 'cost', label: 'Cost / accepted task', limit: '+20%', championValue: 0, candidateValue: 0, unit: '$', breached: false }]

  },
  {
    id: 'canary_design_shadow',
    agentId: 'design',
    label: 'Shadow: Gemini Flash 12k context',
    championModelId: 'google/gemini-2.5-flash:free',
    candidateModelId: 'google/gemini-2.5-flash:free',
    trafficPct: 15,
    status: 'shadow',
    sampleSize: 61,
    minSample: 200,
    startedAt: now - 1 * DAY,
    haltReason: null,
    guardrails: [
    { id: 'parse', label: 'Parse failure rate', limit: '+2pp', championValue: 1.8, candidateValue: 1.6, unit: '%', breached: false },
    { id: 'reject', label: 'User rejection rate', limit: '+5pp', championValue: 9.0, candidateValue: 8.2, unit: '%', breached: false },
    { id: 'p95', label: 'p95 latency', limit: '+50%', championValue: 1700, candidateValue: 2400, unit: 'ms', breached: false },
    { id: 'cost', label: 'Cost / accepted task', limit: '+20%', championValue: 0, candidateValue: 0, unit: '$', breached: false }]

  }];

}