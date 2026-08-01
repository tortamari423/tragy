import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { BUILTIN_DESIGN_PRESETS, BUILTIN_SKILL_PRESETS } from '../engine/presets';
import {
  COMPONENTS,
  DECISIONS,
  EDGES,
  FILES,
  HISTORY_TASKS,
  HISTORY_USAGE,
  PROJECTS,
  WORKSPACE,
  seedMemory } from
'../engine/seed';
import { estimateTokens, hash, uid, toTitle } from '../engine/format';
import { computeCost, defaultModelForClass } from '../engine/modelCatalog';
import {
  assertRunnable,
  createPipeline,
  needsClarification,
  preflight,
  replayStep,
  runExecution,
  runIntake,
  runPlanning,
  type Preflight,
  type RunDeps } from
'../engine/runner';
import { buildContextBundle } from '../engine/contextEngine';
import { deriveComponentName } from '../engine/generators';
import type {
  AgentId,
  Artifact,
  CacheEntry,
  ChatMessage,
  ComponentEntry,
  ContextBundle,
  Decision,
  DesignPreset,
  FileIndexEntry,
  MemoryDoc,
  MemoryKind,
  Mode,
  Pipeline,
  Project,
  QualityDial,
  RunEvent,
  SkillPreset,
  Task,
  TaskOptions,
  UsageEvent } from
'../engine/types';

export type WorkspaceTab = 'chat' | 'preview' | 'code' | 'agents';
export type InspectorSection = 'context' | 'files' | 'tokens' | 'cost' | 'pipeline';

export interface PendingRun {
  taskId: string;
  preflight: Preflight;
}

interface Settings {
  dial: QualityDial;
  theme: 'dark' | 'light';
  speed: number;
  approveThresholdCents: number;
  monthlyBudgetCents: number;
  modelOverrides: Partial<Record<AgentId, string>>;
  sound: boolean;
  /** V1 quota guards — requests, not dollars, are the scarce resource. */
  approveThresholdRequests: number;
  dailyRequestGuard: number;
  /** Restricts provider context to summaries; raw project source never leaves. */
  sendProjectSource: boolean;
  /** Timestamp the free-tier data-use disclosure was acknowledged. */
  privacyAcknowledgedAt: number | null;
}

interface UiState {
  activeTab: WorkspaceTab;
  sidebarCollapsed: boolean;
  sidebarWidth: number;
  inspectorWidth: number;
  inspectorSection: InspectorSection;
  paletteOpen: boolean;
  costDrawerOpen: boolean;
  selectedArtifactId: string | null;
  composerMode: Mode | null;
  composerOptions: TaskOptions;
  pinned: string[];
  excluded: string[];
  activeTaskId: string | null;
  running: boolean;
  pendingRun: PendingRun | null;
  reindexing: {total: number;done: number;} | null;
  notice: string | null;
}

interface StudioState {
  workspace: typeof WORKSPACE;
  projects: Project[];
  activeProjectId: string;
  memory: Record<string, MemoryDoc[]>;
  files: FileIndexEntry[];
  components: ComponentEntry[];
  edges: typeof EDGES;
  decisions: Decision[];
  tasks: Task[];
  messages: ChatMessage[];
  pipelines: Pipeline[];
  artifacts: Artifact[];
  usage: UsageEvent[];
  cache: Record<string, CacheEntry>;
  cacheStats: {hits: number;tokensSaved: number;costSavedCents: number;};
  designPresets: DesignPreset[];
  skillPresets: SkillPreset[];
  settings: Settings;
  ui: UiState;

  /* actions */
  setActiveProject: (id: string) => void;
  createProject: (name: string, description: string) => string;
  setUi: (patch: Partial<UiState>) => void;
  setSettings: (patch: Partial<Settings>) => void;
  selectMode: (mode: Mode | null) => void;
  setComposerOption: <K extends keyof TaskOptions>(key: K, value: TaskOptions[K]) => void;
  togglePin: (itemId: string) => void;
  toggleExclude: (itemId: string) => void;
  send: (prompt: string) => Promise<void>;
  confirmPendingRun: () => Promise<void>;
  cancelPendingRun: () => void;
  answerClarify: (answers: string[]) => Promise<void>;
  approvePlan: () => Promise<void>;
  cancelRun: () => void;
  replay: (agent: AgentId, modelId: string) => Promise<void>;
  acceptArtifact: (id: string) => void;
  rejectArtifact: (id: string) => void;
  commitStaged: (taskId: string) => void;
  reindex: () => Promise<void>;
  saveMemoryDoc: (kind: MemoryKind, content: string) => void;
  saveDesignPreset: (preset: DesignPreset) => void;
  deleteDesignPreset: (id: string) => void;
  saveSkillPreset: (preset: SkillPreset) => void;
  applyDesignPreset: (presetId: string) => void;
  applySkillPreset: (presetId: string) => void;
  previewBundle: (agent: AgentId, prompt: string) => ContextBundle;
}

const initialUi: UiState = {
  activeTab: 'chat',
  sidebarCollapsed: false,
  sidebarWidth: 256,
  inspectorWidth: 360,
  inspectorSection: 'context',
  paletteOpen: false,
  costDrawerOpen: false,
  selectedArtifactId: null,
  composerMode: null,
  composerOptions: {
    useProjectContext: false,
    framework: 'React 19',
    styling: 'Tailwind + tokens',
    uiLibrary: 'shadcn/ui',
    category: 'Data display',
    a11y: 'AA',
    responsive: ['mobile', 'tablet', 'desktop'],
    projectType: 'Dashboard',
    pages: '',
    depth: 'mvp'
  },
  pinned: [],
  excluded: [],
  activeTaskId: null,
  running: false,
  pendingRun: null,
  reindexing: null,
  notice: null
};

let cancelled = false;

export const useStudio = create<StudioState>()(
  persist(
    (set, get) => {
      /* ------------------------------------------------------- helpers */

      const project = (): Project =>
      get().projects.find((p) => p.id === get().activeProjectId) ?? get().projects[0];

      const makeDeps = (): RunDeps => {
        const state = get();
        const proj = project();
        return {
          project: proj,
          memory: state.memory[proj.id] ?? [],
          files: state.files.filter((f) => f.projectId === proj.id),
          components: state.components.filter((c) => c.projectId === proj.id),
          edges: state.edges,
          dial: state.settings.dial,
          cacheEntries: state.cache,
          pinned: state.ui.pinned,
          excluded: state.ui.excluded,
          modelOverrides: state.settings.modelOverrides,
          speed: state.settings.speed,
          onCacheWrite: (entry) =>
          set((s) => ({ cache: { ...s.cache, [entry.keyHash]: entry } })),
          onCacheHit: (keyHash, saved) =>
          set((s) => ({
            cacheStats: {
              hits: s.cacheStats.hits + 1,
              tokensSaved: s.cacheStats.tokensSaved + saved.tokensSaved,
              costSavedCents: s.cacheStats.costSavedCents + saved.costSavedCents
            },
            cache: s.cache[keyHash] ?
            {
              ...s.cache,
              [keyHash]: { ...s.cache[keyHash], hitCount: s.cache[keyHash].hitCount + 1 }
            } :
            s.cache
          })),
          shouldCancel: () => cancelled
        };
      };

      const applyEvent = (event: RunEvent) => {
        set((state) => {
          switch (event.type) {
            case 'pipeline.created':
              return { pipelines: [...state.pipelines, event.pipeline] };

            case 'pipeline.plan':
              return {
                pipelines: state.pipelines.map((p) =>
                p.id === event.pipelineId ? { ...p, plan: event.plan } : p
                )
              };

            case 'pipeline.status':
              return {
                pipelines: state.pipelines.map((p) =>
                p.id === event.pipelineId ? { ...p, status: event.status } : p
                ),
                tasks: state.tasks.map((t) =>
                t.pipelineId === event.pipelineId ?
                {
                  ...t,
                  status:
                  event.status === 'done' ?
                  'complete' :
                  event.status === 'cancelled' ?
                  'cancelled' :
                  event.status === 'running' ?
                  'running' :
                  'awaiting'
                } :
                t
                )
              };

            case 'step.start':{
                return {
                  pipelines: state.pipelines.map((p) => {
                    if (p.id !== event.step.pipelineId) return p;
                    const idx = p.steps.findIndex(
                      (s) => s.agent === event.step.agent && s.status === 'queued'
                    );
                    const steps = [...p.steps];
                    if (idx >= 0) steps[idx] = { ...event.step, orderIndex: idx };else
                    steps.push({ ...event.step, orderIndex: steps.length });
                    return { ...p, steps };
                  })
                };
              }

            case 'step.delta':
              return {
                pipelines: state.pipelines.map((p) => ({
                  ...p,
                  steps: p.steps.map((s) =>
                  s.id === event.stepId ? { ...s, output: s.output + event.delta } : s
                  )
                }))
              };

            case 'step.usage':
              return {
                pipelines: state.pipelines.map((p) => ({
                  ...p,
                  steps: p.steps.map((s) =>
                  s.id === event.stepId ?
                  {
                    ...s,
                    tokensIn: event.tokensIn,
                    tokensOut: event.tokensOut,
                    costCents: event.costCents
                  } :
                  s
                  )
                }))
              };

            case 'step.done':{
                const step = event.step;
                const usageEvent: UsageEvent = {
                  id: uid('usage'),
                  projectId: state.activeProjectId,
                  taskId: state.pipelines.find((p) => p.id === step.pipelineId)?.taskId,
                  stepId: step.id,
                  mode: state.pipelines.find((p) => p.id === step.pipelineId)?.mode ?? 'text',
                  agent: step.agent,
                  modelId: step.modelId,
                  tokensIn: step.tokensIn,
                  tokensOut: step.tokensOut,
                  cachedTokens: step.cachedTokens,
                  costCents: step.costCents,
                  createdAt: Date.now()
                };
                return {
                  pipelines: state.pipelines.map((p) =>
                  p.id === step.pipelineId ?
                  {
                    ...p,
                    totalCostCents: p.totalCostCents + step.costCents,
                    steps: p.steps.map((s) => s.id === step.id ? { ...step } : s)
                  } :
                  p
                  ),
                  usage: [...state.usage, usageEvent],
                  tasks: state.tasks.map((t) =>
                  t.pipelineId === step.pipelineId ?
                  {
                    ...t,
                    costCents: t.costCents + step.costCents,
                    tokensIn: t.tokensIn + step.tokensIn,
                    tokensOut: t.tokensOut + step.tokensOut
                  } :
                  t
                  )
                };
              }

            case 'step.error':
              return {
                pipelines: state.pipelines.map((p) => ({
                  ...p,
                  steps: p.steps.map((s) =>
                  s.id === event.stepId ? { ...s, status: 'failed', error: event.error } : s
                  )
                }))
              };

            case 'message.created':
              return { messages: [...state.messages, event.message] };

            case 'message.delta':
              return {
                messages: state.messages.map((m) =>
                m.id === event.messageId ? { ...m, content: m.content + event.delta } : m
                )
              };

            case 'message.done':{
                const message = state.messages.find((m) => m.id === event.messageId);
                const pipeline = state.pipelines.find((p) => p.taskId === message?.taskId);
                const step = pipeline?.steps.find((s) => s.agent === message?.agent);
                return {
                  messages: state.messages.map((m) =>
                  m.id === event.messageId ?
                  {
                    ...m,
                    streaming: false,
                    tokensIn: step?.tokensIn ?? m.tokensIn,
                    tokensOut: step?.tokensOut ?? m.tokensOut,
                    costCents: step?.costCents ?? m.costCents,
                    cacheHit: step?.cacheHit ?? m.cacheHit
                  } :
                  m
                  )
                };
              }

            case 'artifact.created':
              return { artifacts: [...state.artifacts, event.artifact] };

            case 'quality.report':
              return {
                pipelines: state.pipelines.map((p) =>
                p.id === event.pipelineId ? { ...p, quality: event.report } : p
                )
              };

            case 'decision.created':
              return { decisions: [event.decision, ...state.decisions] };

            case 'run.done':
              return {
                pipelines: state.pipelines.map((p) =>
                p.id === event.pipelineId ? { ...p, finishedAt: Date.now() } : p
                )
              };

            default:
              return {};
          }
        });
      };

      const drive = async (gen: AsyncGenerator<RunEvent>) => {
        cancelled = false;
        set((s) => ({ ui: { ...s.ui, running: true } }));
        try {
          for await (const event of gen) {
            if (cancelled) break;
            applyEvent(event);
          }
        } catch (error) {
          set((s) => ({
            ui: {
              ...s.ui,
              notice: error instanceof Error ? error.message : 'Run failed'
            }
          }));
        } finally {
          set((s) => ({ ui: { ...s.ui, running: false } }));
        }
      };

      const spentThisMonth = () => {
        const start = new Date();
        start.setDate(1);
        start.setHours(0, 0, 0, 0);
        return get().
        usage.filter((u) => u.createdAt >= start.getTime()).
        reduce((sum, u) => sum + u.costCents, 0);
      };

      const startRun = async (taskId: string) => {
        const task = get().tasks.find((t) => t.id === taskId);
        if (!task) return;
        const pipeline = createPipeline(task);
        set((s) => ({
          tasks: s.tasks.map((t) => t.id === task.id ? { ...t, pipelineId: pipeline.id, status: 'running' } : t),
          messages:
          task.mode === 'text' ?
          s.messages :
          [
          ...s.messages,
          {
            id: uid('msg'),
            taskId: task.id,
            projectId: task.projectId,
            role: 'agent',
            mode: task.mode,
            kind: 'pipeline',
            content: '',
            tokensIn: 0,
            tokensOut: 0,
            costCents: 0,
            cacheHit: false as const,
            pipelineId: pipeline.id,
            createdAt: Date.now()
          }]

        }));
        await drive(runIntake({ ...task, pipelineId: pipeline.id }, pipeline, makeDeps()));
      };

      /* -------------------------------------------------------- state */

      return {
        workspace: WORKSPACE,
        projects: PROJECTS,
        activeProjectId: PROJECTS[0].id,
        memory: seedMemory(),
        files: FILES,
        components: COMPONENTS,
        edges: EDGES,
        decisions: DECISIONS,
        tasks: HISTORY_TASKS,
        messages: [],
        pipelines: [],
        artifacts: [],
        usage: HISTORY_USAGE,
        cache: {},
        cacheStats: { hits: 0, tokensSaved: 0, costSavedCents: 0 },
        designPresets: BUILTIN_DESIGN_PRESETS,
        skillPresets: BUILTIN_SKILL_PRESETS,
        settings: {
          dial: 'balanced',
          theme: 'dark',
          speed: 2.5,
          approveThresholdCents: 25,
          monthlyBudgetCents: WORKSPACE.monthlyBudgetCents,
          modelOverrides: {},
          sound: false,
          approveThresholdRequests: 6,
          dailyRequestGuard: 400,
          sendProjectSource: true,
          privacyAcknowledgedAt: null
        },
        ui: initialUi,

        setActiveProject: (id) =>
        set((s) => ({
          activeProjectId: id,
          ui: { ...s.ui, activeTaskId: null, activeTab: 'chat', selectedArtifactId: null }
        })),

        createProject: (name, description) => {
          const id = uid('prj');
          const proj: Project = {
            id,
            name,
            slug: name.toLowerCase().replace(/\s+/g, '-'),
            description,
            status: 'draft',
            designPresetId: 'dp_custom_premium',
            skillPresetId: 'sp_react_strict',
            memoryVersion: 1,
            createdAt: Date.now(),
            indexedAt: null
          };
          const blank = (kind: MemoryKind, content: string): MemoryDoc => ({
            kind,
            content,
            version: 1,
            hash: hash(content),
            tokenCount: estimateTokens(content),
            updatedAt: Date.now()
          });
          set((s) => ({
            projects: [...s.projects, proj],
            activeProjectId: id,
            memory: {
              ...s.memory,
              [id]: [
              blank('project', `# ${name}\n\n## Goal\n${description}\n\n## Non-goals\n- \n`),
              blank('design', '# Design System\n\nPick a design preset to generate this document.\n'),
              blank('skill', '# Engineering Skill\n\nPick a skill preset to generate this document.\n'),
              blank('architecture', '# Architecture\n\nMaintained automatically after the first accepted task.\n')]

            }
          }));
          return id;
        },

        setUi: (patch) => set((s) => ({ ui: { ...s.ui, ...patch } })),
        setSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),

        selectMode: (mode) =>
        set((s) => ({ ui: { ...s.ui, composerMode: mode, notice: null } })),

        setComposerOption: (key, value) =>
        set((s) => ({ ui: { ...s.ui, composerOptions: { ...s.ui.composerOptions, [key]: value } } })),

        togglePin: (itemId) =>
        set((s) => ({
          ui: {
            ...s.ui,
            pinned: s.ui.pinned.includes(itemId) ?
            s.ui.pinned.filter((i) => i !== itemId) :
            [...s.ui.pinned, itemId]
          }
        })),

        toggleExclude: (itemId) =>
        set((s) => ({
          ui: {
            ...s.ui,
            excluded: s.ui.excluded.includes(itemId) ?
            s.ui.excluded.filter((i) => i !== itemId) :
            [...s.ui.excluded, itemId]
          }
        })),

        send: async (prompt) => {
          const { ui } = get();
          const mode = ui.composerMode;
          if (!mode) {
            set((s) => ({ ui: { ...s.ui, notice: 'Select a mode to begin' } }));
            return;
          }
          const proj = project();
          const task: Task = {
            id: uid('task'),
            projectId: proj.id,
            mode,
            title: toTitle(prompt),
            prompt,
            resolvedPrompt: prompt,
            options: { ...ui.composerOptions },
            status: 'draft',
            costCents: 0,
            tokensIn: 0,
            tokensOut: 0,
            createdAt: Date.now()
          };
          try {
            assertRunnable(task);
          } catch (error) {
            set((s) => ({
              ui: { ...s.ui, notice: error instanceof Error ? error.message : 'Cannot run' }
            }));
            return;
          }

          const userMessage: ChatMessage = {
            id: uid('msg'),
            taskId: task.id,
            projectId: proj.id,
            role: 'user',
            mode,
            kind: 'text',
            content: prompt,
            tokensIn: estimateTokens(prompt),
            tokensOut: 0,
            costCents: 0,
            cacheHit: false,
            createdAt: Date.now()
          };

          set((s) => ({
            tasks: [...s.tasks, task],
            messages: [...s.messages, userMessage],
            ui: { ...s.ui, activeTaskId: task.id, notice: null }
          }));

          const estimate = preflight(task, makeDeps());
          const budget = get().settings.monthlyBudgetCents;
          if (spentThisMonth() + estimate.costCents > budget) {
            set((s) => ({
              messages: [
              ...s.messages,
              {
                id: uid('msg'),
                taskId: task.id,
                projectId: proj.id,
                role: 'system',
                mode,
                kind: 'notice',
                content: `Blocked: this run would exceed the workspace monthly cap. Raise the cap in Settings or wait for the next period.`,
                tokensIn: 0,
                tokensOut: 0,
                costCents: 0,
                cacheHit: false,
                createdAt: Date.now()
              }]

            }));
            return;
          }

          // Quota, not cost, gates the run: one request per pipeline step.
          if (estimate.perAgent.length > get().settings.approveThresholdRequests) {
            set((s) => ({ ui: { ...s.ui, pendingRun: { taskId: task.id, preflight: estimate } } }));
            return;
          }
          await startRun(task.id);
        },

        confirmPendingRun: async () => {
          const pending = get().ui.pendingRun;
          if (!pending) return;
          set((s) => ({ ui: { ...s.ui, pendingRun: null } }));
          await startRun(pending.taskId);
        },

        cancelPendingRun: () => {
          const pending = get().ui.pendingRun;
          if (!pending) return;
          set((s) => ({
            ui: { ...s.ui, pendingRun: null },
            tasks: s.tasks.map((t) => t.id === pending.taskId ? { ...t, status: 'cancelled' } : t),
            messages: [
            ...s.messages,
            {
              id: uid('msg'),
              taskId: pending.taskId,
              projectId: s.activeProjectId,
              role: 'system',
              mode: s.ui.composerMode ?? 'text',
              kind: 'notice',
              content: 'Run cancelled before any tokens were spent.',
              tokensIn: 0,
              tokensOut: 0,
              costCents: 0,
              cacheHit: false,
              createdAt: Date.now()
            }]

          }));
        },

        answerClarify: async (answers) => {
          const state = get();
          const taskId = state.ui.activeTaskId;
          const task = state.tasks.find((t) => t.id === taskId);
          const pipeline = state.pipelines.find((p) => p.id === task?.pipelineId);
          if (!task || !pipeline) return;
          const resolved = `${task.prompt}\n\nClarifications: ${answers.filter(Boolean).join(' · ')}`;
          set((s) => ({
            tasks: s.tasks.map((t) => t.id === task.id ? { ...t, resolvedPrompt: resolved } : t),
            messages: [
            ...s.messages,
            {
              id: uid('msg'),
              taskId: task.id,
              projectId: task.projectId,
              role: 'user',
              mode: task.mode,
              kind: 'text',
              content: answers.filter(Boolean).join(' · '),
              tokensIn: estimateTokens(answers.join(' ')),
              tokensOut: 0,
              costCents: 0,
              cacheHit: false,
              createdAt: Date.now()
            }]

          }));
          await drive(runPlanning({ ...task, resolvedPrompt: resolved }, pipeline, makeDeps()));
        },

        approvePlan: async () => {
          const state = get();
          const task = state.tasks.find((t) => t.id === state.ui.activeTaskId);
          const pipeline = state.pipelines.find((p) => p.id === task?.pipelineId);
          if (!task || !pipeline) return;
          await drive(runExecution(task, pipeline, makeDeps()));
        },

        cancelRun: () => {
          cancelled = true;
          const state = get();
          const task = state.tasks.find((t) => t.id === state.ui.activeTaskId);
          if (!task?.pipelineId) return;
          set((s) => ({
            pipelines: s.pipelines.map((p) =>
            p.id === task.pipelineId ?
            {
              ...p,
              status: 'cancelled',
              steps: p.steps.map((step) =>
              step.status === 'running' || step.status === 'queued' ?
              { ...step, status: 'skipped' } :
              step
              )
            } :
            p
            ),
            tasks: s.tasks.map((t) => t.id === task.id ? { ...t, status: 'cancelled' } : t),
            ui: { ...s.ui, running: false }
          }));
        },

        replay: async (agent, modelId) => {
          const state = get();
          const task = state.tasks.find((t) => t.id === state.ui.activeTaskId);
          const pipeline = state.pipelines.find((p) => p.id === task?.pipelineId);
          if (!task || !pipeline) return;
          await drive(replayStep(task, pipeline, agent, modelId, makeDeps()));
        },

        acceptArtifact: (id) =>
        set((s) => ({
          artifacts: s.artifacts.map((a) => a.id === id ? { ...a, status: 'accepted' } : a)
        })),

        rejectArtifact: (id) =>
        set((s) => ({
          artifacts: s.artifacts.map((a) => a.id === id ? { ...a, status: 'rejected' } : a)
        })),

        commitStaged: (taskId) => {
          const state = get();
          const accepted = state.artifacts.filter(
            (a) => a.taskId === taskId && a.status === 'accepted'
          );
          if (accepted.length === 0) return;
          const proj = project();
          const task = state.tasks.find((t) => t.id === taskId);

          const newFiles: FileIndexEntry[] = accepted.
          filter((a) => !state.files.some((f) => f.path === a.path && f.projectId === proj.id)).
          map((a) => ({
            id: `file_${hash(a.path)}`,
            projectId: proj.id,
            path: a.path,
            language: a.language,
            size: a.content.length,
            tokens: estimateTokens(a.content, 'code'),
            hash: hash(a.content),
            summary: `Committed from task "${task?.title ?? taskId}" by the ${a.agent} agent.`,
            exports: [],
            imports: [],
            symbols: [],
            tags: ['generated'],
            editFrequency: 1,
            lastIndexedAt: Date.now(),
            stale: false
          }));

          const componentArtifact = accepted.find((a) => a.kind === 'component');
          const newComponents: ComponentEntry[] = componentArtifact ?
          [
          {
            id: uid('cmp'),
            projectId: proj.id,
            name: deriveComponentName(task?.prompt ?? '', task?.options.category),
            path: componentArtifact.path,
            category: task?.options.category ?? 'Generated',
            description: `Generated by Component Studio from "${task?.title ?? ''}".`,
            props: [
            { name: 'variant', type: "'default' | 'compact' | 'emphasis'", required: false, description: 'Visual weight' },
            { name: 'label', type: 'string', required: false, description: 'Eyebrow label' },
            { name: 'loading', type: 'boolean', required: false, description: 'Skeleton state' },
            { name: 'error', type: 'string', required: false, description: 'Error state message' }],

            variants: ['default', 'compact', 'emphasis'],
            dependencies: ['lib/tokens.ts', 'lib/cn.ts'],
            tokensUsed: ['color.surface', 'color.border', 'radius.md', 'motion.micro'],
            tokens: estimateTokens(componentArtifact.content, 'code'),
            createdAt: Date.now(),
            origin: 'generated',
            demo: 'card'
          }] :

          [];

          set((s) => ({
            files: [...s.files, ...newFiles],
            components: [...s.components, ...newComponents],
            projects: s.projects.map((p) =>
            p.id === proj.id ?
            { ...p, memoryVersion: p.memoryVersion + 1, indexedAt: Date.now(), status: 'active' } :
            p
            ),
            ui: {
              ...s.ui,
              notice: `Committed ${accepted.length} file${accepted.length === 1 ? '' : 's'} to project memory · memory_version → v${proj.memoryVersion + 1}`
            }
          }));
        },

        reindex: async () => {
          const proj = project();
          const targets = get().files.filter((f) => f.projectId === proj.id);
          set((s) => ({ ui: { ...s.ui, reindexing: { total: targets.length, done: 0 } } }));
          const batch = Math.max(6, Math.ceil(targets.length / 24));
          for (let i = 0; i < targets.length; i += batch) {
            // unchanged files are skipped by hash — only stale files cost a summariser call
            await new Promise((r) => setTimeout(r, 60));
            const done = Math.min(targets.length, i + batch);
            set((s) => ({ ui: { ...s.ui, reindexing: { total: targets.length, done } } }));
          }
          const stale = targets.filter((f) => f.stale);
          // Quota optimisation: file summaries are BATCHED into as few calls as
          // the context window allows rather than one call per file.
          const summariserModel = defaultModelForClass('fast');
          const staleTokens = stale.reduce((sum, f) => sum + f.tokens, 0);
          const perCall = Math.max(1, Math.floor(summariserModel.contextWindow * 0.6));
          const summariserCalls = stale.length ? Math.max(1, Math.ceil(staleTokens / perCall)) : 0;
          const summariserCost = stale.reduce(
            (sum, f) => sum + computeCost(summariserModel.id, f.tokens, 60),
            0
          );
          set((s) => ({
            files: s.files.map((f) => f.projectId === proj.id ? { ...f, stale: false, lastIndexedAt: Date.now() } : f),
            projects: s.projects.map((p) => p.id === proj.id ? { ...p, indexedAt: Date.now() } : p),
            usage: stale.length ?
            [
            ...s.usage,
            {
              id: uid('usage'),
              projectId: proj.id,
              mode: 'component' as Mode,
              agent: 'summarizer' as AgentId,
              modelId: summariserModel.id,
              tokensIn: staleTokens,
              tokensOut: stale.length * 60,
              cachedTokens: targets.reduce((sum, f) => sum + (f.stale ? 0 : f.tokens), 0),
              costCents: summariserCost,
              createdAt: Date.now()
            }] :

            s.usage,
            ui: {
              ...s.ui,
              reindexing: null,
              notice: `Re-indexed ${targets.length} files · ${stale.length} changed, ${
              targets.length - stale.length} skipped by hash · ${
              summariserCalls} batched summariser ${
              summariserCalls === 1 ? 'request' : 'requests'} spent`

            }
          }));
        },

        saveMemoryDoc: (kind, content) => {
          const proj = project();
          set((s) => ({
            memory: {
              ...s.memory,
              [proj.id]: (s.memory[proj.id] ?? []).map((doc) =>
              doc.kind === kind ?
              {
                ...doc,
                content,
                version: doc.version + 1,
                hash: hash(content),
                tokenCount: estimateTokens(content),
                updatedAt: Date.now()
              } :
              doc
              )
            },
            projects: s.projects.map((p) =>
            p.id === proj.id ? { ...p, memoryVersion: p.memoryVersion + 1 } : p
            ),
            // memory_version bump invalidates every cached response for this project
            cache: Object.fromEntries(
              Object.entries(s.cache).filter(([, entry]) => entry.projectId !== proj.id)
            ),
            ui: {
              ...s.ui,
              notice: `${kind}.md saved · memory_version → v${proj.memoryVersion + 1} · cache invalidated for this project`
            }
          }));
        },

        saveDesignPreset: (preset) =>
        set((s) => ({
          designPresets: s.designPresets.some((p) => p.id === preset.id) ?
          s.designPresets.map((p) => p.id === preset.id ? preset : p) :
          [...s.designPresets, preset]
        })),

        deleteDesignPreset: (id) =>
        set((s) => ({ designPresets: s.designPresets.filter((p) => p.id !== id || p.isBuiltin) })),

        saveSkillPreset: (preset) =>
        set((s) => ({
          skillPresets: s.skillPresets.some((p) => p.id === preset.id) ?
          s.skillPresets.map((p) => p.id === preset.id ? preset : p) :
          [...s.skillPresets, preset]
        })),

        applyDesignPreset: (presetId) => {
          const proj = project();
          set((s) => ({
            projects: s.projects.map((p) => p.id === proj.id ? { ...p, designPresetId: presetId } : p)
          }));
        },

        applySkillPreset: (presetId) => {
          const proj = project();
          set((s) => ({
            projects: s.projects.map((p) => p.id === proj.id ? { ...p, skillPresetId: presetId } : p)
          }));
        },

        previewBundle: (agent, prompt) => {
          const state = get();
          const proj = project();
          return buildContextBundle({
            agent,
            mode: state.ui.composerMode ?? 'component',
            prompt,
            options: state.ui.composerOptions,
            files: state.files.filter((f) => f.projectId === proj.id),
            components: state.components.filter((c) => c.projectId === proj.id),
            memory: state.memory[proj.id] ?? [],
            edges: state.edges,
            memoryVersion: proj.memoryVersion,
            pinned: state.ui.pinned,
            excluded: state.ui.excluded
          });
        }
      };
    },
    {
      name: 'ai-dev-studio-v1',
      partialize: (state) => ({
        projects: state.projects,
        activeProjectId: state.activeProjectId,
        memory: state.memory,
        components: state.components,
        decisions: state.decisions,
        tasks: state.tasks,
        messages: state.messages,
        pipelines: state.pipelines,
        artifacts: state.artifacts,
        usage: state.usage,
        cacheStats: state.cacheStats,
        designPresets: state.designPresets,
        skillPresets: state.skillPresets,
        settings: state.settings,
        ui: {
          ...state.ui,
          running: false,
          pendingRun: null,
          paletteOpen: false,
          costDrawerOpen: false,
          reindexing: null,
          notice: null
        }
      })
    }
  )
);

/* ---------------------------------------------------------- selectors */

export function useActiveProject(): Project {
  return useStudio(
    (s) => s.projects.find((p) => p.id === s.activeProjectId) ?? s.projects[0]
  );
}

export function useActiveTask(): Task | undefined {
  return useStudio((s) => s.tasks.find((t) => t.id === s.ui.activeTaskId));
}

export function useActivePipeline(): Pipeline | undefined {
  return useStudio((s) => {
    const task = s.tasks.find((t) => t.id === s.ui.activeTaskId);
    return s.pipelines.find((p) => p.id === task?.pipelineId);
  });
}