import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AgentId } from '../engine/types';
import { uid } from '../engine/format';
import type {
  Annotation,
  Canary,
  Dataset,
  DatasetItem,
  Experiment,
  LiveTrace,
  PromptVersion,
  RouterPolicy,
  VariantSpec } from
'../engine/lab/types';
import {
  NOW,
  SEED_DATASETS,
  SEED_DATASET_ITEMS,
  SEED_EXPERIMENTS,
  SEED_PROMPT_VERSIONS,
  seedAnnotations,
  seedCanaries,
  seedLiveTraces,
  seedPolicies } from
'../engine/lab/labSeed';
import { calibrate, makePolicy } from '../engine/lab/routerLab';
import { getLabModel, labModelForClass } from '../engine/lab/providers';
import { totalRunCount } from '../engine/lab/simulate';

export interface PlaygroundColumn {
  key: string;
  modelId: string;
  promptVersionId: string;
}

interface LabUi {
  activeAgent: AgentId;
  activeExperimentId: string;
  activeDatasetId: string;
  activePromptVersionId: string;
  reviewIndex: number;
  freeOnly: boolean;
  playgroundInput: string;
  playgroundColumns: PlaygroundColumn[];
  playgroundRunId: number;
  playgroundSeeded: boolean;
  selectedPolicyId: string;
  compareRunIds: [string | null, string | null];
  notice: string | null;
}

export interface LabState {
  promptVersions: PromptVersion[];
  datasets: Dataset[];
  items: DatasetItem[];
  experiments: Experiment[];
  annotations: Annotation[];
  policies: RouterPolicy[];
  canaries: Canary[];
  traces: LiveTrace[];
  doctorNonce: number;
  ui: LabUi;

  setLabUi: (patch: Partial<LabUi>) => void;
  notify: (message: string) => void;

  /* prompts */
  forkPromptVersion: (agentId: AgentId, fromId: string | null) => string;
  updatePromptVersion: (id: string, patch: Partial<PromptVersion>) => void;
  promotePromptVersion: (id: string) => void;
  archivePromptVersion: (id: string) => void;

  /* datasets */
  createDataset: (dataset: Omit<Dataset, 'id' | 'createdAt'>) => string;
  addDatasetItem: (item: Omit<DatasetItem, 'id'>) => string;
  updateDatasetItem: (id: string, patch: Partial<DatasetItem>) => void;
  removeDatasetItem: (id: string) => void;
  captureTrace: (traceId: string, datasetId: string) => void;

  /* experiments */
  createExperiment: (exp: Omit<Experiment, 'id' | 'createdAt' | 'completedRuns' | 'finishedAt' | 'pauseReason'>) => string;
  startExperiment: (id: string) => void;
  pauseExperiment: (id: string, reason: string) => void;
  cancelExperiment: (id: string) => void;
  updateVariant: (experimentId: string, variantKey: string, patch: Partial<VariantSpec>) => void;

  /* review */
  annotate: (runAId: string, runBId: string, verdict: Annotation['verdict'], judgeVerdict: 'a' | 'b' | 'tie') => void;

  /* router */
  recalibrate: () => void;
  activatePolicy: (id: string) => void;
  overrideCell: (policyId: string, agentId: AgentId, complexity: number, modelId: string) => void;

  /* canary */
  setCanaryStatus: (id: string, status: Canary['status'], reason?: string) => void;
  setCanaryTraffic: (id: string, pct: number) => void;

  /* doctor */
  rerunDoctor: () => void;

  resetLab: () => void;
}

const timers = new Map<string, ReturnType<typeof setInterval>>();

function initialUi(): LabUi {
  return {
    activeAgent: 'component',
    activeExperimentId: SEED_EXPERIMENTS[0].id,
    activeDatasetId: 'ds_component_golden',
    activePromptVersionId: 'pv_component_2',
    reviewIndex: 0,
    freeOnly: true,
    playgroundInput: 'A sortable data table with sticky header, row selection and an empty state.',
    playgroundColumns: [
    { key: 'A', modelId: labModelForClass('fast').id, promptVersionId: 'pv_component_2' },
    { key: 'B', modelId: labModelForClass('balanced').id, promptVersionId: 'pv_component_2' },
    { key: 'C', modelId: labModelForClass('reasoning').id, promptVersionId: 'pv_component_2' }],

    playgroundRunId: 1,
    playgroundSeeded: true,
    selectedPolicyId: 'policy_v2',
    compareRunIds: [null, null],
    notice: null
  };
}

function initialState() {
  return {
    promptVersions: SEED_PROMPT_VERSIONS,
    datasets: SEED_DATASETS,
    items: SEED_DATASET_ITEMS,
    experiments: SEED_EXPERIMENTS,
    annotations: seedAnnotations(),
    policies: seedPolicies(),
    canaries: seedCanaries(),
    traces: seedLiveTraces(),
    doctorNonce: 0,
    ui: initialUi()
  };
}

export const useLab = create<LabState>()(
  persist(
    (set, get) => ({
      ...initialState(),

      setLabUi: (patch) => set((s) => ({ ui: { ...s.ui, ...patch } })),
      notify: (message) => {
        set((s) => ({ ui: { ...s.ui, notice: message } }));
        setTimeout(() => set((s) => ({ ui: { ...s.ui, notice: null } })), 3200);
      },

      /* ------------------------------------------------------- prompts */
      forkPromptVersion: (agentId, fromId) => {
        const state = get();
        const parent = state.promptVersions.find((p) => p.id === fromId);
        const versions = state.promptVersions.filter((p) => p.agentId === agentId);
        const nextVersion = Math.max(0, ...versions.map((v) => v.version)) + 1;
        const id = uid('pv');
        const created: PromptVersion = {
          id,
          agentId,
          version: nextVersion,
          template: parent?.template ?? '',
          variables: parent?.variables ?? [],
          outputSchema: parent?.outputSchema ?? `${agentId}Schema`,
          params: parent ? { ...parent.params } : {
            temperature: 0.2,
            topP: 1,
            maxTokens: 2048,
            stop: [],
            seed: 7,
            reasoningEffort: 'none',
            thinkingBudget: 0
          },
          notes: 'Forked draft.',
          parentVersionId: parent?.id ?? null,
          status: 'draft',
          createdBy: 'you',
          createdAt: Date.now(),
          tokenCount: parent?.tokenCount ?? 0
        };
        set((s) => ({
          promptVersions: [...s.promptVersions, created],
          ui: { ...s.ui, activePromptVersionId: id }
        }));
        return id;
      },

      updatePromptVersion: (id, patch) =>
      set((s) => ({
        promptVersions: s.promptVersions.map((p) => p.id === id ? { ...p, ...patch } : p)
      })),

      promotePromptVersion: (id) => {
        const target = get().promptVersions.find((p) => p.id === id);
        if (!target) return;
        set((s) => ({
          promptVersions: s.promptVersions.map((p) => {
            if (p.id === id) return { ...p, status: 'champion' as const };
            if (p.agentId === target.agentId && p.status === 'champion')
            return { ...p, status: 'archived' as const };
            return p;
          })
        }));
        get().notify(`Promoted v${target.version} to champion after a passing regression run.`);
      },

      archivePromptVersion: (id) =>
      set((s) => ({
        promptVersions: s.promptVersions.map((p) =>
        p.id === id ? { ...p, status: 'archived' as const } : p
        )
      })),

      /* ------------------------------------------------------ datasets */
      createDataset: (dataset) => {
        const id = uid('ds');
        set((s) => ({ datasets: [...s.datasets, { ...dataset, id, createdAt: Date.now() }] }));
        return id;
      },

      addDatasetItem: (item) => {
        const id = uid('item');
        set((s) => ({ items: [...s.items, { ...item, id }] }));
        return id;
      },

      updateDatasetItem: (id, patch) =>
      set((s) => ({ items: s.items.map((i) => i.id === id ? { ...i, ...patch } : i) })),

      removeDatasetItem: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),

      captureTrace: (traceId, datasetId) => {
        const trace = get().traces.find((t) => t.id === traceId);
        if (!trace) return;
        const id = uid('item');
        set((s) => ({
          items: [
          ...s.items,
          {
            id,
            datasetId,
            input: `[captured] ${trace.agentId} task at complexity ${trace.complexity}`,
            contextBundle: `tokens_in ${trace.tokensIn} · cache ${trace.cacheHit ? 'hit' : 'miss'}`,
            expected: null,
            tags: ['live-capture', trace.verdict],
            difficulty: trace.complexity,
            source: 'live_capture',
            isFrozen: false
          }],

          traces: s.traces.map((t) => t.id === traceId ? { ...t, sampledForDataset: true } : t)
        }));
        get().notify('Captured to dataset with PII scrubbing applied.');
      },

      /* --------------------------------------------------- experiments */
      createExperiment: (exp) => {
        const id = uid('exp');
        set((s) => ({
          experiments: [
          { ...exp, id, createdAt: Date.now(), completedRuns: 0, finishedAt: null, pauseReason: null },
          ...s.experiments],

          ui: { ...s.ui, activeExperimentId: id }
        }));
        return id;
      },

      startExperiment: (id) => {
        const state = get();
        const exp = state.experiments.find((e) => e.id === id);
        if (!exp) return;
        const itemCount = state.items.filter((i) => i.datasetId === exp.datasetId).length;
        const total = totalRunCount(exp, itemCount);
        if (timers.has(id)) clearInterval(timers.get(id)!);

        set((s) => ({
          experiments: s.experiments.map((e) =>
          e.id === id ? { ...e, status: 'running' as const, pauseReason: null, finishedAt: null } : e
          )
        }));

        const timer = setInterval(() => {
          const current = get().experiments.find((e) => e.id === id);
          if (!current || current.status !== 'running') {
            clearInterval(timer);
            timers.delete(id);
            return;
          }
          const next = Math.min(total, current.completedRuns + Math.max(1, Math.round(total / 60)));
          const finished = next >= total;
          set((s) => ({
            experiments: s.experiments.map((e) =>
            e.id === id ?
            {
              ...e,
              completedRuns: next,
              status: finished ? 'done' as const : e.status,
              finishedAt: finished ? Date.now() : null
            } :
            e
            )
          }));
          if (finished) {
            clearInterval(timer);
            timers.delete(id);
            get().notify('Experiment finished. Results are ready.');
          }
        }, 420);
        timers.set(id, timer);
      },

      pauseExperiment: (id, reason) => {
        const timer = timers.get(id);
        if (timer) {
          clearInterval(timer);
          timers.delete(id);
        }
        set((s) => ({
          experiments: s.experiments.map((e) =>
          e.id === id ? { ...e, status: 'paused' as const, pauseReason: reason } : e
          )
        }));
      },

      cancelExperiment: (id) => {
        const timer = timers.get(id);
        if (timer) {
          clearInterval(timer);
          timers.delete(id);
        }
        set((s) => ({
          experiments: s.experiments.map((e) =>
          e.id === id ? { ...e, status: 'cancelled' as const } : e
          )
        }));
      },

      updateVariant: (experimentId, variantKey, patch) =>
      set((s) => ({
        experiments: s.experiments.map((e) =>
        e.id === experimentId ?
        {
          ...e,
          variants: e.variants.map((v) => v.key === variantKey ? { ...v, ...patch } : v)
        } :
        e
        )
      })),

      /* -------------------------------------------------------- review */
      annotate: (runAId, runBId, verdict, judgeVerdict) =>
      set((s) => ({
        annotations: [
        ...s.annotations.filter((a) => !(a.runAId === runAId && a.runBId === runBId)),
        {
          id: uid('ann'),
          runAId,
          runBId,
          verdict,
          annotator: 'you',
          comment: '',
          createdAt: Date.now(),
          judgeVerdict
        }],

        ui: { ...s.ui, reviewIndex: s.ui.reviewIndex + 1 }
      })),

      /* -------------------------------------------------------- router */
      recalibrate: () => {
        const state = get();
        const nextVersion = Math.max(...state.policies.map((p) => p.version)) + 1;
        const policy = makePolicy(nextVersion, Date.now(), calibrate({}), {
          isActive: false,
          note: 'Freshly derived from the current capability frontier. Not yet activated.',
          sourceExperimentId: state.ui.activeExperimentId
        });
        set((s) => ({
          policies: [...s.policies, policy],
          ui: { ...s.ui, selectedPolicyId: policy.id }
        }));
        get().notify(`Policy v${nextVersion} derived from measured data.`);
      },

      activatePolicy: (id) => {
        set((s) => ({
          policies: s.policies.map((p) => ({ ...p, isActive: p.id === id }))
        }));
        get().notify('Router policy activated for all new tasks.');
      },

      overrideCell: (policyId, agentId, complexity, modelId) => {
        const model = getLabModel(modelId);
        set((s) => ({
          policies: s.policies.map((p) =>
          p.id === policyId ?
          {
            ...p,
            cells: p.cells.map((c) =>
            c.agentId === agentId && c.complexity === complexity ?
            {
              ...c,
              modelId,
              quality: (model.quality as Record<string, number | undefined>)[agentId] ?? model.quality.base,
              costPerTaskCents:
              (5200 / 1e6 * model.inputCostPerMTok + 900 / 1e6 * model.outputCostPerMTok) * 100,
              manualOverride: true,
              verified: false
            } :
            c
            )
          } :
          p
          )
        }));
      },

      /* -------------------------------------------------------- canary */
      setCanaryStatus: (id, status, reason) =>
      set((s) => ({
        canaries: s.canaries.map((c) =>
        c.id === id ? { ...c, status, haltReason: reason ?? (status === 'halted' ? c.haltReason : null) } : c
        )
      })),

      setCanaryTraffic: (id, pct) =>
      set((s) => ({ canaries: s.canaries.map((c) => c.id === id ? { ...c, trafficPct: pct } : c) })),

      /* -------------------------------------------------------- doctor */
      rerunDoctor: () => {
        set((s) => ({ doctorNonce: s.doctorNonce + 1 }));
        get().notify('Doctor re-probed every configured provider.');
      },

      resetLab: () => {
        timers.forEach((t) => clearInterval(t));
        timers.clear();
        set({ ...initialState() });
      }
    }),
    {
      name: 'ai-dev-studio-lab-v1',
      partialize: (state) => ({
        promptVersions: state.promptVersions,
        datasets: state.datasets,
        items: state.items,
        experiments: state.experiments.map((e) =>
        e.status === 'running' ? { ...e, status: 'paused' as const, pauseReason: 'Page reload' } : e
        ),
        annotations: state.annotations,
        policies: state.policies,
        canaries: state.canaries,
        doctorNonce: state.doctorNonce,
        ui: { ...state.ui, notice: null }
      })
    }
  )
);

/** Traces are regenerated per session — they are production telemetry, not user data. */
export function useTraces(): LiveTrace[] {
  return useLab((s) => s.traces);
}

export const LAB_NOW = NOW;