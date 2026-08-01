/**
 * AI Development Studio — domain types.
 *
 * These mirror the server-side data model 1:1 (projects, memory_docs,
 * file_index, component_registry, pipelines, pipeline_steps, artifacts,
 * model_catalog, usage_events, ai_cache) so the simulated engine can be
 * swapped for real API calls without touching the UI layer.
 */

export type Mode = 'text' | 'component' | 'web';

export type AgentId =
'promptIntelligence' |
'planner' |
'design' |
'component' |
'programming' |
'integration' |
'qualityReview' |
'summarizer' |
'classifier';

export type Capability =
'longContext' |
'toolUse' |
'structuredOutput' |
'vision' |
'code' |
'reasoning';

export type MemoryKind = 'project' | 'design' | 'skill' | 'architecture';

export type QualityDial = 'economy' | 'balanced' | 'maximum';

/**
 * Provider ids are DATA, not a closed enum — model_catalog is a database
 * table. V1 contains only `gemini` rows; the type stays open so adding a
 * provider in V2 is a catalog row, not a type change.
 */
export type Provider = string;

/** Kept deliberately. V1 only ever contains `free` rows. */
export type ModelTier = 'local' | 'free' | 'cheap' | 'standard' | 'premium';

/**
 * Agents reference a CAPABILITY CLASS, never a model name. The router
 * resolves class → concrete model at call time from the live catalog.
 */
export type ModelClass = 'fast' | 'balanced' | 'reasoning';

/** Free-tier quota limits as reported by the provider. */
export interface ModelLimits {
  /** requests per minute */
  rpm: number;
  /** requests per day */
  rpd: number;
  /** tokens per minute */
  tpm: number;
}

export interface ModelInfo {
  id: string;
  provider: Provider;
  modelKey: string;
  displayName: string;
  /** dollars per million tokens — 0.00 on every free-tier row */
  inputCostPerMTok: number;
  outputCostPerMTok: number;
  contextWindow: number;
  maxOutputTokens: number;
  capabilities: Capability[];
  tier: ModelTier;
  modelClass: ModelClass;
  limits: ModelLimits;
  /** 1–5 role quality scores; roles absent fall back to baseQuality */
  quality: Partial<Record<AgentId, number>> & {base: number;};
  avgLatencyMs: number;
  enabled: boolean;
  supportsContextCaching: boolean;
  /** Provider may use requests on this model to improve its products. */
  trainsOnData: boolean;
  /** Where this row came from — live discovery or the seed fallback. */
  source: 'discovered' | 'seed-fallback';
  discoveredAt: number | null;
}

export interface AgentDefinition {
  id: AgentId;
  name: string;
  role: string;
  internal: boolean;
  requiredCapabilities: Capability[];
  qualityFloor: 1 | 2 | 3 | 4 | 5;
  accent: string;
  contextPolicy: {
    tierADocs: MemoryKind[];
    tierBDocs: MemoryKind[];
    needsSource: boolean;
    tokenBudget: number;
  };
}

/* ---------------------------------------------------------------- project */

export interface Project {
  id: string;
  name: string;
  slug: string;
  description: string;
  status: 'active' | 'archived' | 'draft';
  designPresetId: string;
  skillPresetId: string;
  memoryVersion: number;
  createdAt: number;
  indexedAt: number | null;
}

export interface MemoryDoc {
  kind: MemoryKind;
  content: string;
  version: number;
  hash: string;
  tokenCount: number;
  updatedAt: number;
}

export interface FileIndexEntry {
  id: string;
  projectId: string;
  path: string;
  language: string;
  size: number;
  tokens: number;
  hash: string;
  summary: string;
  exports: string[];
  imports: string[];
  symbols: string[];
  tags: string[];
  editFrequency: number;
  lastIndexedAt: number;
  stale: boolean;
}

export interface ComponentProp {
  name: string;
  type: string;
  required: boolean;
  description: string;
}

export interface ComponentEntry {
  id: string;
  projectId: string;
  name: string;
  path: string;
  category: string;
  description: string;
  props: ComponentProp[];
  variants: string[];
  dependencies: string[];
  tokensUsed: string[];
  tokens: number;
  createdAt: number;
  origin: 'existing' | 'generated';
  demo?: string;
}

export interface DependencyEdge {
  from: string;
  to: string;
  kind: 'import' | 'type' | 'style';
}

export interface Decision {
  id: string;
  projectId: string;
  title: string;
  rationale: string;
  alternatives: string[];
  agent: AgentId;
  relatedFiles: string[];
  createdAt: number;
}

/* ---------------------------------------------------------------- context */

export type ContextReason =
'always' |
'keyword' |
'vector' |
'graph' |
'registry' |
'pinned' |
'memory';

export interface ContextItem {
  id: string;
  label: string;
  path?: string;
  kind: 'memory' | 'file' | 'component' | 'types' | 'tokens' | 'rules';
  reason: ContextReason;
  reasonDetail: string;
  tokens: number;
  includedAs: 'full' | 'summary';
  score: number;
}

export interface DroppedItem {
  label: string;
  tokens: number;
  reason: string;
}

export interface ContextBundle {
  items: ContextItem[];
  totalTokens: number;
  budget: number;
  dropped: DroppedItem[];
  agent: AgentId;
}

/* ----------------------------------------------------------------- router */

export interface RouteCandidate {
  modelId: string;
  score: number;
  note: string;
  rejected?: string;
}

export type RouteDegradation = 'quota-downgrade' | 'no-class-match' | 'below-floor' | 'judge-self-grading';

export interface RouteDecision {
  modelId: string;
  complexity: 1 | 2 | 3 | 4 | 5;
  qualityFloor: number;
  rationale: string;
  candidates: RouteCandidate[];
  escalatedFrom?: string;
  override?: boolean;
  /** The class the agent asked for. */
  requestedClass: ModelClass;
  /** The class actually resolved — differs when quota forced a downgrade. */
  servedClass: ModelClass;
  degradation?: RouteDegradation;
  /** Human-readable quota note shown in the inspector. */
  quotaNote?: string;
}

/* --------------------------------------------------------------- pipeline */

export type StepStatus = 'queued' | 'running' | 'done' | 'failed' | 'skipped';

export type CacheHit = false | 'exact' | 'semantic';

export interface PipelineStep {
  id: string;
  pipelineId: string;
  agent: AgentId;
  orderIndex: number;
  pass: number;
  status: StepStatus;
  modelId: string;
  route?: RouteDecision;
  contextBundle?: ContextBundle;
  tokensIn: number;
  tokensOut: number;
  cachedTokens: number;
  costCents: number;
  latencyMs: number;
  cacheHit: CacheHit;
  retryCount: number;
  dependsOn: AgentId[];
  headline: string;
  output: string;
  error?: string;
  startedAt?: number;
  finishedAt?: number;
}

export interface PlanPage {
  route: string;
  name: string;
  purpose: string;
  components: string[];
}

export interface PipelinePlan {
  summary: string;
  pages: PlanPage[];
  workBreakdown: {agent: AgentId;work: string;estimateCents: number;}[];
  estimateCents: number;
  estimateTokens: number;
}

export interface QualityDimension {
  name: string;
  score: number;
  threshold: number;
  note: string;
}

export interface QualityReport {
  pass: number;
  dimensions: QualityDimension[];
  passed: boolean;
  fixes: {agent: AgentId;issue: string;}[];
}

export type PipelineStatus =
'idle' |
'awaiting-clarification' |
'awaiting-approval' |
'running' |
'done' |
'cancelled' |
'failed';

export interface Pipeline {
  id: string;
  taskId: string;
  projectId: string;
  mode: Mode;
  template: string;
  status: PipelineStatus;
  steps: PipelineStep[];
  totalCostCents: number;
  plan?: PipelinePlan;
  quality?: QualityReport;
  startedAt: number;
  finishedAt?: number;
}

/* ----------------------------------------------------------- tasks & chat */

export interface TaskOptions {
  useProjectContext?: boolean;
  framework?: string;
  styling?: string;
  uiLibrary?: string;
  category?: string;
  extendComponentId?: string;
  a11y?: string;
  responsive?: string[];
  projectType?: string;
  pages?: string;
  depth?: 'concept' | 'mvp' | 'production';
  budgetCents?: number;
  modelOverride?: string;
}

export interface Task {
  id: string;
  projectId: string;
  mode: Mode;
  title: string;
  prompt: string;
  resolvedPrompt: string;
  options: TaskOptions;
  status: 'draft' | 'running' | 'awaiting' | 'complete' | 'cancelled' | 'failed';
  pipelineId?: string;
  costCents: number;
  tokensIn: number;
  tokensOut: number;
  createdAt: number;
  branchedFrom?: string;
}

export type MessageKind = 'text' | 'clarify' | 'plan' | 'pipeline' | 'quality' | 'notice';

export interface ChatMessage {
  id: string;
  taskId: string;
  projectId: string;
  role: 'user' | 'agent' | 'system';
  mode: Mode;
  kind: MessageKind;
  agent?: AgentId;
  modelId?: string;
  content: string;
  streaming?: boolean;
  tokensIn: number;
  tokensOut: number;
  costCents: number;
  cacheHit: CacheHit;
  rationale?: string;
  pipelineId?: string;
  clarify?: {question: string;options: string[];}[];
  createdAt: number;
}

/* -------------------------------------------------------------- artifacts */

export type ArtifactKind = 'file' | 'component' | 'doc' | 'design_spec' | 'plan' | 'diff';

export interface Artifact {
  id: string;
  taskId: string;
  projectId: string;
  kind: ArtifactKind;
  path: string;
  language: string;
  content: string;
  previousContent?: string;
  version: number;
  status: 'proposed' | 'accepted' | 'rejected';
  agent: AgentId;
  createdAt: number;
  registryConflict?: string;
}

/* ------------------------------------------------------------ cost, cache */

export interface UsageEvent {
  id: string;
  projectId: string;
  taskId?: string;
  stepId?: string;
  mode: Mode;
  agent: AgentId;
  modelId: string;
  tokensIn: number;
  tokensOut: number;
  cachedTokens: number;
  costCents: number;
  createdAt: number;
}

export interface CacheEntry {
  keyHash: string;
  projectId: string;
  agent: AgentId;
  modelId: string;
  contextHash: string;
  promptVector: number[];
  response: string;
  tokensIn: number;
  tokensOut: number;
  tokensSaved: number;
  costSavedCents: number;
  hitCount: number;
  createdAt: number;
}

/* --------------------------------------------------------------- presets */

export interface DesignTokens {
  colors: {
    background: string;
    surface: string;
    overlay: string;
    primary: string;
    secondary: string;
    accent: string;
    foreground: string;
    muted: string;
    border: string;
  };
  typography: {
    fontFamily: string;
    monoFamily: string;
    scaleRatio: number;
    bodySize: number;
    headingWeight: number;
    tracking: number;
  };
  layout: {
    spacingBase: number;
    radius: number;
    containerWidth: number;
    density: 'compact' | 'comfortable' | 'spacious';
  };
  effects: {
    shadowStrength: number;
    glassBlur: number;
    glassSaturation: number;
    borderOpacity: number;
    glow: boolean;
    noise: boolean;
  };
  motion: {
    micro: number;
    standard: number;
    emphasized: number;
    easing: string;
    springStiffness: number;
    springDamping: number;
  };
}

export interface DesignPreset {
  id: string;
  name: string;
  description: string;
  isBuiltin: boolean;
  tokens: DesignTokens;
}

export interface SkillRule {
  id: string;
  kind: 'must' | 'mustNot';
  text: string;
}

export interface SkillConfig {
  framework: string;
  styling: string;
  uiLibrary: string;
  architecture: string;
  typescript: 'loose' | 'strict';
  a11y: 'A' | 'AA' | 'AAA';
  testing: string;
  seo: boolean;
  perfBudget: string;
  rules: SkillRule[];
}

export interface SkillPreset {
  id: string;
  name: string;
  description: string;
  isBuiltin: boolean;
  config: SkillConfig;
}

/* ------------------------------------------------------------ run events */

export type RunEvent =
{type: 'pipeline.created';pipeline: Pipeline;} |
{type: 'pipeline.plan';pipelineId: string;plan: PipelinePlan;} |
{type: 'pipeline.status';pipelineId: string;status: PipelineStatus;} |
{type: 'step.start';step: PipelineStep;} |
{type: 'step.delta';stepId: string;delta: string;} |
{type: 'step.usage';stepId: string;tokensIn: number;tokensOut: number;costCents: number;} |
{type: 'step.done';step: PipelineStep;} |
{type: 'step.error';stepId: string;error: string;} |
{type: 'message.created';message: ChatMessage;} |
{type: 'message.delta';messageId: string;delta: string;} |
{type: 'message.done';messageId: string;} |
{type: 'artifact.created';artifact: Artifact;} |
{type: 'quality.report';pipelineId: string;report: QualityReport;} |
{type: 'decision.created';decision: Decision;} |
{type: 'run.done';pipelineId: string;};