import { AGENTS, PIPELINE_TEMPLATES, assertAgentAllowed } from './agents';
import { bundleHash, buildContextBundle, estimateBundleCost } from './contextEngine';
import { cacheKey, lookupCache, makeCacheEntry, savingsFor } from './cache';
import { classifyComplexity, route } from './router';
import { computeCost, getModel } from './modelCatalog';
import { quota } from './quota';
import { estimateTokens, hash, uid } from './format';
import {
  agentHeadline,
  agentOutput,
  buildPlan,
  clarifyQuestions,
  componentArtifacts,
  deriveComponentName,
  deriveFeatureName,
  qualityReport,
  textAnswer,
  webArtifacts,
  type AgentOutputContext,
  type GeneratedFile } from
'./generators';
import type {
  AgentId,
  Artifact,
  CacheEntry,
  ChatMessage,
  ComponentEntry,
  DependencyEdge,
  FileIndexEntry,
  MemoryDoc,
  Pipeline,
  PipelineStep,
  Project,
  QualityDial,
  RunEvent,
  Task } from
'./types';

export interface RunDeps {
  project: Project;
  memory: MemoryDoc[];
  files: FileIndexEntry[];
  components: ComponentEntry[];
  edges: DependencyEdge[];
  dial: QualityDial;
  cacheEntries: Record<string, CacheEntry>;
  pinned: string[];
  excluded: string[];
  modelOverrides: Partial<Record<AgentId, string>>;
  speed: number;
  onCacheWrite: (entry: CacheEntry) => void;
  onCacheHit: (keyHash: string, saved: {tokensSaved: number;costSavedCents: number;}) => void;
  shouldCancel: () => boolean;
}

/** THE MODE GATE. Enforced here, at the engine entry point, so no programmatic
 *  path can start a run without a mode selected. */
export function assertRunnable(task: Pick<Task, 'mode' | 'prompt'>): void {
  if (!task.mode) throw new Error('MODE_REQUIRED: select a mode before running a task');
  if (!PIPELINE_TEMPLATES[task.mode]) throw new Error(`MODE_INVALID: ${task.mode}`);
  if (!task.prompt.trim()) throw new Error('PROMPT_REQUIRED');
}

const wait = (ms: number, speed: number) =>
new Promise<void>((resolve) => setTimeout(resolve, Math.max(8, ms / Math.max(0.25, speed))));

export function createPipeline(task: Task): Pipeline {
  assertRunnable(task);
  const template = PIPELINE_TEMPLATES[task.mode];
  return {
    id: uid('pipe'),
    taskId: task.id,
    projectId: task.projectId,
    mode: task.mode,
    template: template.name,
    status: 'running',
    steps: template.steps.map((s, i) => ({
      id: uid('step'),
      pipelineId: '',
      agent: s.agent,
      orderIndex: i,
      pass: 1,
      status: 'queued',
      modelId: '',
      tokensIn: 0,
      tokensOut: 0,
      cachedTokens: 0,
      costCents: 0,
      latencyMs: 0,
      cacheHit: false,
      retryCount: 0,
      dependsOn: s.dependsOn,
      headline: '',
      output: ''
    })),
    totalCostCents: 0,
    startedAt: Date.now()
  };
}

function outputContext(task: Task, deps: RunDeps, pass = 1, plan?: Pipeline['plan'], fixes?: string[]): AgentOutputContext {
  const nearest = deps.components.slice(0, 5);
  return {
    mode: task.mode,
    prompt: task.resolvedPrompt || task.prompt,
    options: task.options,
    componentName: deriveComponentName(task.prompt, task.options.category),
    feature: deriveFeatureName(task.prompt),
    plan,
    nearest,
    pass,
    fixes
  };
}

interface StepParams {
  task: Task;
  pipeline: Pipeline;
  agent: AgentId;
  deps: RunDeps;
  pass?: number;
  plan?: Pipeline['plan'];
  fixes?: string[];
  escalateFrom?: string;
  forceModel?: string;
  expectedOut?: number;
}

async function* executeStep(params: StepParams): AsyncGenerator<RunEvent, PipelineStep> {
  const { task, pipeline, agent, deps } = params;
  const pass = params.pass ?? 1;
  assertAgentAllowed(task.mode, agent);
  const def = AGENTS[agent];

  const bundle = buildContextBundle({
    agent,
    mode: task.mode,
    prompt: task.resolvedPrompt || task.prompt,
    options: task.options,
    files: deps.files,
    components: deps.components,
    memory: deps.memory,
    edges: deps.edges,
    memoryVersion: deps.project.memoryVersion,
    pinned: deps.pinned,
    excluded: deps.excluded
  });

  const fileCount = bundle.items.filter((i) => i.kind === 'file').length;
  const classification = classifyComplexity(task.resolvedPrompt || task.prompt, task.mode, fileCount);

  const ctx = outputContext(task, deps, pass, params.plan, params.fixes);
  const output = agent === 'promptIntelligence' && task.mode === 'text' ?
  textAnswer(task.prompt, classification.complexity) :
  agentOutput(agent, ctx);
  const expectedOut = params.expectedOut ?? estimateTokens(output, 'code');

  const decision = route({
    agent,
    complexity: classification.complexity,
    dial: deps.dial,
    contextTokens: bundle.totalTokens,
    expectedOutTokens: expectedOut,
    interactive: agent === 'promptIntelligence' || task.mode === 'text',
    escalateFrom: params.escalateFrom,
    override: params.forceModel ?? deps.modelOverrides[agent] ?? undefined
  });

  const contextHash = hash(bundleHash(bundle));
  const keyInput = {
    agent,
    modelId: decision.modelId,
    contextHash,
    memoryVersion: deps.project.memoryVersion,
    resolvedPrompt: task.resolvedPrompt || task.prompt,
    options: task.options
  };
  const cached = pass === 1 ? lookupCache(deps.cacheEntries, keyInput) : { hit: false as const };

  /* ---------------------------------------------------- quota enforcement
   * Dollars are not the scarce resource on a free tier; requests are. Every
   * step passes the token bucket before it may spend one, and exhaustion is
   * handled by the four-step degradation policy rather than a generic error. */
  const quotaPlan = quota.planDegradation(
    decision.requestedClass,
    decision.modelId,
    bundle.totalTokens + expectedOut,
    Boolean(cached.hit)
  );
  let pacingNote = '';
  if (quotaPlan.step === 'downgrade' && quotaPlan.modelId) {
    decision.modelId = quotaPlan.modelId;
    decision.servedClass = quotaPlan.modelClass;
    decision.degradation = 'quota-downgrade';
    decision.rationale = `${quotaPlan.message} ${decision.rationale}`;
    keyInput.modelId = quotaPlan.modelId;
  } else if (quotaPlan.step === 'queue') {
    pacingNote = ` · queued — free quota pacing, starts in ~${Math.ceil(quotaPlan.waitMs / 1000)}s`;
    decision.quotaNote = quotaPlan.message;
  }

  const model = getModel(decision.modelId);

  const step: PipelineStep = {
    id: uid('step'),
    pipelineId: pipeline.id,
    agent,
    orderIndex: pipeline.steps.length,
    pass,
    status: 'running',
    modelId: decision.modelId,
    route: decision,
    contextBundle: bundle,
    tokensIn: 0,
    tokensOut: 0,
    cachedTokens: 0,
    costCents: 0,
    latencyMs: 0,
    cacheHit: cached.hit,
    retryCount: params.escalateFrom ? 1 : 0,
    dependsOn: PIPELINE_TEMPLATES[task.mode].steps.find((s) => s.agent === agent)?.dependsOn ?? [],
    headline: `${agentHeadline(agent, ctx)}${pacingNote}`,
    output: '',
    startedAt: Date.now()
  };

  yield { type: 'step.start', step };

  // Step 4 of the degradation policy — explicit, actionable, with a reset time.
  if (quotaPlan.step === 'fail') {
    step.status = 'failed';
    step.error = quotaPlan.message;
    step.headline = 'Free quota exhausted';
    step.finishedAt = Date.now();
    yield { type: 'step.error', stepId: step.id, error: quotaPlan.message };
    yield { type: 'step.done', step: { ...step } };
    return step;
  }

  // Step 3 — pace against the free RPM instead of stalling silently.
  if (quotaPlan.step === 'queue' && quotaPlan.waitMs > 0) {
    await wait(Math.min(quotaPlan.waitMs, 2400), deps.speed);
    quota.releaseQueued();
    step.headline = agentHeadline(agent, ctx);
  }

  if (cached.hit && cached.entry) {
    const saved = savingsFor(cached.entry);
    await wait(90, deps.speed);
    step.output = cached.entry.response;
    step.latencyMs = 70;
    step.tokensIn = 0;
    step.tokensOut = 0;
    step.cachedTokens = saved.tokensSaved;
    step.costCents = 0;
    step.status = 'done';
    step.finishedAt = Date.now();
    step.headline = `${agentHeadline(agent, ctx)} · reused from cache (${cached.hit}) — no request spent`;
    quota.noteCacheSave();
    deps.onCacheHit(cached.entry.keyHash, saved);
    yield { type: 'step.delta', stepId: step.id, delta: cached.entry.response };
    yield { type: 'step.usage', stepId: step.id, tokensIn: 0, tokensOut: 0, costCents: 0 };
    yield { type: 'step.done', step: { ...step } };
    return step;
  }

  // stream the output in chunks, pacing against the model's real average latency
  const chunkCount = 12;
  const chunkSize = Math.ceil(output.length / chunkCount);
  const perChunk = Math.max(30, model.avgLatencyMs * 0.9 / chunkCount);
  let streamed = '';
  for (let i = 0; i < output.length; i += chunkSize) {
    if (deps.shouldCancel()) {
      step.status = 'skipped';
      step.finishedAt = Date.now();
      yield { type: 'step.done', step: { ...step } };
      return step;
    }
    const delta = output.slice(i, i + chunkSize);
    streamed += delta;
    await wait(perChunk, deps.speed);
    yield { type: 'step.delta', stepId: step.id, delta };
  }

  const tokensIn = bundle.totalTokens + estimateTokens(task.resolvedPrompt || task.prompt);
  const tokensOut = estimateTokens(streamed, 'code');
  const costCents = computeCost(decision.modelId, tokensIn, tokensOut);

  step.output = streamed;
  step.tokensIn = tokensIn;
  step.tokensOut = tokensOut;
  step.costCents = costCents;
  step.latencyMs = model.avgLatencyMs * (0.85 + bundle.totalTokens / 20000 * 0.6);
  step.status = 'done';
  step.finishedAt = Date.now();

  deps.onCacheWrite(
    makeCacheEntry(keyInput, task.projectId, streamed, tokensIn, tokensOut)
  );

  yield { type: 'step.usage', stepId: step.id, tokensIn, tokensOut, costCents };
  yield { type: 'step.done', step: { ...step } };
  return step;
}

function artifactFrom(
task: Task,
agent: AgentId,
file: GeneratedFile,
kind: Artifact['kind'] = 'file')
: Artifact {
  return {
    id: uid('art'),
    taskId: task.id,
    projectId: task.projectId,
    kind,
    path: file.path,
    language: file.language,
    content: file.content,
    previousContent: file.previousContent,
    version: file.previousContent ? 2 : 1,
    status: 'proposed',
    agent,
    createdAt: Date.now(),
    registryConflict: file.registryConflict
  };
}

function agentMessage(task: Task, agent: AgentId, modelId: string, content: string): ChatMessage {
  return {
    id: uid('msg'),
    taskId: task.id,
    projectId: task.projectId,
    role: 'agent',
    mode: task.mode,
    kind: 'text',
    agent,
    modelId,
    content,
    streaming: false,
    tokensIn: 0,
    tokensOut: 0,
    costCents: 0,
    cacheHit: false,
    createdAt: Date.now()
  };
}

/* ------------------------------------------------------------ pre-flight */

export interface Preflight {
  tokens: number;
  costCents: number;
  perAgent: {agent: AgentId;modelId: string;tokens: number;costCents: number;rationale: string;}[];
}

export function preflight(task: Task, deps: RunDeps): Preflight {
  assertRunnable(task);
  const template = PIPELINE_TEMPLATES[task.mode];
  const perAgent: Preflight['perAgent'] = [];
  let tokens = 0;
  let costCents = 0;

  for (const { agent } of template.steps) {
    const bundle = buildContextBundle({
      agent,
      mode: task.mode,
      prompt: task.prompt,
      options: task.options,
      files: deps.files,
      components: deps.components,
      memory: deps.memory,
      edges: deps.edges,
      memoryVersion: deps.project.memoryVersion,
      pinned: deps.pinned,
      excluded: deps.excluded
    });
    const fileCount = bundle.items.filter((i) => i.kind === 'file').length;
    const classification = classifyComplexity(task.prompt, task.mode, fileCount);
    const decision = route({
      agent,
      complexity: classification.complexity,
      dial: deps.dial,
      contextTokens: bundle.totalTokens,
      interactive: agent === 'promptIntelligence',
      override: deps.modelOverrides[agent] ?? undefined
    });
    const cost = estimateBundleCost(bundle, decision.modelId, agent === 'promptIntelligence' ? 400 : 1400);
    tokens += bundle.totalTokens;
    costCents += cost;
    perAgent.push({
      agent,
      modelId: decision.modelId,
      tokens: bundle.totalTokens,
      costCents: cost,
      rationale: decision.rationale
    });
  }
  return { tokens, costCents, perAgent };
}

export function needsClarification(task: Task): boolean {
  if (task.mode !== 'web') return false;
  if (task.options.depth && task.options.pages) return false;
  const words = task.prompt.trim().split(/\s+/).length;
  const classification = classifyComplexity(task.prompt, task.mode, 6);
  return words < 14 || classification.confidence < 0.6;
}

/* ----------------------------------------------------------- run phases */

/** Phase 1 — intake. Text mode completes here; component mode runs through;
 *  web mode stops at the clarify gate or the plan approval gate. */
export async function* runIntake(task: Task, pipeline: Pipeline, deps: RunDeps): AsyncGenerator<RunEvent> {
  assertRunnable(task);
  yield { type: 'pipeline.created', pipeline };

  const intake = yield* executeStep({ task, pipeline, agent: 'promptIntelligence', deps });

  if (task.mode === 'text') {
    const message = agentMessage(task, 'promptIntelligence', intake.modelId, '');
    message.streaming = true;
    message.cacheHit = intake.cacheHit;
    message.rationale = intake.route?.rationale;
    yield { type: 'message.created', message };
    const chunks = intake.output.match(/[\s\S]{1,90}/g) ?? [];
    for (const chunk of chunks) {
      if (deps.shouldCancel()) break;
      await wait(28, deps.speed);
      yield { type: 'message.delta', messageId: message.id, delta: chunk };
    }
    yield { type: 'message.done', messageId: message.id };
    yield { type: 'pipeline.status', pipelineId: pipeline.id, status: 'done' };
    yield { type: 'run.done', pipelineId: pipeline.id };
    return;
  }

  if (task.mode === 'component') {
    yield* runComponentTail(task, pipeline, deps);
    return;
  }

  if (needsClarification(task)) {
    const message: ChatMessage = {
      ...agentMessage(
        task,
        'promptIntelligence',
        intake.modelId,
        'Confidence is below threshold, so I stopped before spending anything on planning. Three answers and I can produce an accurate plan.'
      ),
      kind: 'clarify',
      clarify: clarifyQuestions(task.prompt)
    };
    yield { type: 'message.created', message };
    yield { type: 'pipeline.status', pipelineId: pipeline.id, status: 'awaiting-clarification' };
    return;
  }

  yield* runPlanning(task, pipeline, deps);
}

/** Phase 2 — planning, ending at the approval gate. */
export async function* runPlanning(task: Task, pipeline: Pipeline, deps: RunDeps): AsyncGenerator<RunEvent> {
  const estimate = preflight(task, deps);
  const planStep = yield* executeStep({ task, pipeline, agent: 'planner', deps });
  const plan = buildPlan(task.prompt, task.options, estimate.costCents, estimate.tokens);

  yield { type: 'pipeline.plan', pipelineId: pipeline.id, plan };
  const message: ChatMessage = {
    ...agentMessage(task, 'planner', planStep.modelId, plan.summary),
    kind: 'plan',
    pipelineId: pipeline.id
  };
  yield { type: 'message.created', message };
  yield { type: 'pipeline.status', pipelineId: pipeline.id, status: 'awaiting-approval' };
}

/** Component Studio tail: Component → Programming → Integration. */
async function* runComponentTail(task: Task, pipeline: Pipeline, deps: RunDeps): AsyncGenerator<RunEvent> {
  const name = deriveComponentName(task.prompt, task.options.category);
  const files = componentArtifacts(name, task.options, deps.components);

  const componentStep = yield* executeStep({ task, pipeline, agent: 'component', deps });
  for (const file of files.slice(0, 2)) {
    yield { type: 'artifact.created', artifact: artifactFrom(task, 'component', file, 'component') };
  }

  yield* executeStep({ task, pipeline, agent: 'programming', deps });
  for (const file of files.slice(2, 4)) {
    yield { type: 'artifact.created', artifact: artifactFrom(task, 'programming', file) };
  }

  const integrationStep = yield* executeStep({ task, pipeline, agent: 'integration', deps });
  for (const file of files.slice(4)) {
    yield { type: 'artifact.created', artifact: artifactFrom(task, 'integration', file) };
  }

  yield {
    type: 'decision.created',
    decision: {
      id: uid('dec'),
      projectId: task.projectId,
      title: `${name} extends ${deps.components[0]?.name ?? 'Panel'} conventions`,
      rationale: `Registry already covers this surface; extending its token contract avoids a duplicate primitive and keeps variants consistent.`,
      alternatives: ['New standalone primitive', `Add a variant to ${deps.components[0]?.name ?? 'Panel'}`],
      agent: 'integration',
      relatedFiles: files.map((f) => f.path).slice(0, 3),
      createdAt: Date.now()
    }
  };

  const summary = `**${name}** is ready — ${files.length} files proposed, all values tokenised.\n\n- ${componentStep.headline}\n- ${integrationStep.headline}\n\nReview the diffs in the Code tab, or open Preview to interact with the variants.`;
  const message = agentMessage(task, 'integration', integrationStep.modelId, '');
  message.streaming = true;
  yield { type: 'message.created', message };
  for (const chunk of summary.match(/[\s\S]{1,80}/g) ?? []) {
    await wait(24, deps.speed);
    yield { type: 'message.delta', messageId: message.id, delta: chunk };
  }
  yield { type: 'message.done', messageId: message.id };
  yield { type: 'pipeline.status', pipelineId: pipeline.id, status: 'done' };
  yield { type: 'run.done', pipelineId: pipeline.id };
}

/** Phase 3 — the expensive half of Web Design Studio, after approval. */
export async function* runExecution(
task: Task,
pipeline: Pipeline,
deps: RunDeps)
: AsyncGenerator<RunEvent> {
  const plan = pipeline.plan ?? buildPlan(task.prompt, task.options, 40, 9000);
  const feature = deriveFeatureName(task.prompt);
  const files = webArtifacts(plan, feature);

  yield { type: 'pipeline.status', pipelineId: pipeline.id, status: 'running' };

  yield* executeStep({ task, pipeline, agent: 'design', deps, plan });
  yield {
    type: 'artifact.created',
    artifact: artifactFrom(
      task,
      'design',
      {
        path: `docs/design/${feature.toLowerCase().replace(/\s+/g, '-')}.json`,
        language: 'json',
        content: agentOutput('design', outputContext(task, deps, 1, plan))
      },
      'design_spec'
    )
  };

  // Component and Programming depend only on Design — they run in parallel.
  const componentFiles = files.filter((f) => f.path.includes('Page.tsx'));
  const programmingFiles = files.filter((f) => f.path.includes('useQuery') || f.path.includes('use') || f.path.includes('router'));

  yield* executeStep({ task, pipeline, agent: 'component', deps, plan });
  for (const file of componentFiles) {
    yield { type: 'artifact.created', artifact: artifactFrom(task, 'component', file, 'component') };
  }

  yield* executeStep({ task, pipeline, agent: 'programming', deps, plan });
  for (const file of programmingFiles) {
    yield { type: 'artifact.created', artifact: artifactFrom(task, 'programming', file) };
  }

  const integrationStep = yield* executeStep({ task, pipeline, agent: 'integration', deps, plan });
  const archFile = files.find((f) => f.path.endsWith('architecture.md'));
  if (archFile) {
    yield { type: 'artifact.created', artifact: artifactFrom(task, 'integration', archFile, 'doc') };
  }
  yield {
    type: 'decision.created',
    decision: {
      id: uid('dec'),
      projectId: task.projectId,
      title: `${feature} reuses the registry table and metric primitives`,
      rationale:
      'Reusing DataTable and MetricCard keeps sorting, virtualisation and token usage consistent, and removes two candidate components from the build.',
      alternatives: ['Purpose-built table for this feature', 'Inline metric markup'],
      agent: 'integration',
      relatedFiles: componentFiles.map((f) => f.path),
      createdAt: Date.now()
    }
  };

  // Quality review with a visible, bounded fix loop (max 2 passes).
  let pass = 1;
  let report = qualityReport(pass, deps.dial);
  let reviewStep = yield* executeStep({ task, pipeline, agent: 'qualityReview', deps, plan, pass });
  yield { type: 'quality.report', pipelineId: pipeline.id, report };

  while (!report.passed && pass < 3) {
    pass += 1;
    const fixes = report.fixes.map((f) => f.issue);
    yield* executeStep({
      task,
      pipeline,
      agent: 'programming',
      deps,
      plan,
      pass,
      fixes,
      escalateFrom: reviewStep.modelId
    });
    report = qualityReport(pass, deps.dial);
    reviewStep = yield* executeStep({ task, pipeline, agent: 'qualityReview', deps, plan, pass });
    yield { type: 'quality.report', pipelineId: pipeline.id, report };
  }

  const message: ChatMessage = {
    ...agentMessage(task, 'qualityReview', reviewStep.modelId, ''),
    kind: 'quality',
    pipelineId: pipeline.id
  };
  message.content = report.passed ?
  `Quality review passed on pass ${report.pass}. ${files.length} files are staged as diffs — accept them individually in the Code tab.` :
  `Quality review still below threshold after ${report.pass} passes. I stopped rather than loop further; the fix list is in the Agents tab.`;
  yield { type: 'message.created', message };
  yield { type: 'pipeline.status', pipelineId: pipeline.id, status: 'done' };
  yield { type: 'run.done', pipelineId: pipeline.id };
  void integrationStep;
}

/** Replay a single step on a different model without re-running the pipeline. */
export async function* replayStep(
task: Task,
pipeline: Pipeline,
agent: AgentId,
modelId: string,
deps: RunDeps)
: AsyncGenerator<RunEvent> {
  yield* executeStep({
    task,
    pipeline,
    agent,
    deps,
    pass: 99,
    forceModel: modelId,
    plan: pipeline.plan
  });
}

export { cacheKey };