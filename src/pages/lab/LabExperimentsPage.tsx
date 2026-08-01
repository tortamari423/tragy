import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Ban, Beaker, Check, Pause, Play, Plus } from 'lucide-react';
import { LabPage } from '../../components/lab/LabShell';
import { MetricTile, ModelChip, TierBadge } from '../../components/lab/LabBits';
import { Panel } from '../../components/primitives/Panel';
import { SectionLabel, StatRow } from '../../components/primitives/Bits';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Textarea } from '../../components/ui/Textarea';
import { Label } from '../../components/ui/Label';
import { Switch } from '../../components/ui/CSwitch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue } from
'../../components/ui/Select';
import { AGENT_LIST, AGENTS } from '../../engine/agents';
import { formatCents, relativeTime } from '../../engine/format';
import { LAB_MODELS, getLabModel, labModelForClass } from '../../engine/lab/providers';
import { minSampleSize } from '../../engine/lab/stats';
import { deriveRuns, preflight, totalRunCount } from '../../engine/lab/simulate';
import type { AgentId } from '../../engine/types';
import type { Experiment, ExperimentStatus } from '../../engine/lab/types';
import { useLab } from '../../state/labStore';

const STATUS_COLOR: Record<ExperimentStatus, string> = {
  draft: 'var(--text-tertiary)',
  queued: 'var(--chart-2)',
  running: 'var(--primary)',
  paused: 'var(--warning)',
  done: 'var(--success)',
  cancelled: 'var(--border-strong)',
  failed: 'var(--danger)'
};

function StatusBadge({ status }: {status: ExperimentStatus;}) {
  const color = STATUS_COLOR[status];
  return (
    <span
      className="rounded px-1.5 py-[2px] text-2xs font-medium uppercase tracking-[0.06em]"
      style={{
        color,
        background: `color-mix(in oklab, ${color} 14%, transparent)`,
        boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${color} 32%, transparent)`
      }}>
      
      {status}
    </span>);

}

export function LabExperimentsPage() {
  const experiments = useLab((s) => s.experiments);
  const datasets = useLab((s) => s.datasets);
  const items = useLab((s) => s.items);
  const ui = useLab((s) => s.ui);
  const setLabUi = useLab((s) => s.setLabUi);
  const startExperiment = useLab((s) => s.startExperiment);
  const pauseExperiment = useLab((s) => s.pauseExperiment);
  const cancelExperiment = useLab((s) => s.cancelExperiment);
  const createExperiment = useLab((s) => s.createExperiment);

  const [wizardOpen, setWizardOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState({
    name: 'Component: cheaper model screening',
    hypothesis: 'A free-tier model matches the champion within 0.3 composite on the golden set.',
    agentId: 'component' as AgentId,
    datasetId: 'ds_component_golden',
    modelIds: [
    labModelForClass('fast').id,
    labModelForClass('balanced').id,
    labModelForClass('reasoning').id],

    repeats: 3,
    freeOnly: true,
    judgeModelId: labModelForClass('reasoning').id,
    costCeilingCents: 0
  });

  const experiment = experiments.find((e) => e.id === ui.activeExperimentId) ?? experiments[0];
  const experimentItems = useMemo(
    () => items.filter((i) => i.datasetId === experiment?.datasetId),
    [items, experiment?.datasetId]
  );
  const runs = useMemo(
    () => experiment ? deriveRuns(experiment, experimentItems) : [],
    [experiment, experimentItems]
  );

  const draftItems = items.filter((i) => i.datasetId === draft.datasetId);
  const draftExperiment: Experiment = {
    id: 'draft',
    name: draft.name,
    hypothesis: draft.hypothesis,
    agentId: draft.agentId,
    datasetId: draft.datasetId,
    variants: draft.modelIds.map((modelId, i) => ({
      key: String.fromCharCode(65 + i),
      label: getLabModel(modelId).displayName,
      modelId,
      promptVersionId: `pv_${draft.agentId}_2`,
      params: {
        temperature: 0,
        topP: 1,
        maxTokens: 2048,
        stop: [],
        seed: 7,
        reasoningEffort: 'none',
        thinkingBudget: 0
      },
      contextBudget: 6000,
      fewShot: 1,
      chainOfThought: false,
      selfCritique: false,
      ordering: 'relevance-first'
    })),
    judge: { mode: 'pairwise', judgeModelId: draft.judgeModelId, positionSwap: true, kappaThreshold: 0.6 },
    repeats: draft.repeats,
    status: 'draft',
    freeOnly: draft.freeOnly,
    costCeilingCents: draft.costCeilingCents,
    createdAt: Date.now(),
    finishedAt: null,
    completedRuns: 0,
    pauseReason: null
  };
  const flight = preflight(draftExperiment, draftItems);
  const requiredSample = minSampleSize(0.78, 0.05);

  const total = experiment ? totalRunCount(experiment, experimentItems.length) : 0;
  const progress = experiment ? Math.min(1, experiment.completedRuns / (total || 1)) : 0;

  const steps = ['Hypothesis', 'Scope', 'Variants', 'Judge', 'Preflight'];

  return (
    <LabPage
      title="Experiments"
      description="Staged search, not brute force: screen one factor at a time on a smoke set, keep the factors with a real effect size, then confirm the winner with repeats and a paired comparison."
      actions={
      <Button size="sm" onClick={() => setWizardOpen((v) => !v)}>
          <Plus className="mr-1.5 size-3.5" aria-hidden />
          New experiment
        </Button>
      }>
      
      {wizardOpen &&
      <Panel
        className="mb-3"
        title="Experiment builder"
        description={`Step ${step + 1} of ${steps.length} — ${steps[step]}`}
        actions={
        <div className="flex items-center gap-1.5">
              {steps.map((s, i) =>
          <span
            key={s}
            className="size-1.5 rounded-full"
            style={{ background: i <= step ? 'var(--primary)' : 'var(--border-strong)' }}
            aria-hidden />

          )}
            </div>
        }>
        
          {step === 0 &&
        <div className="space-y-3">
              <div>
                <Label className="text-2xs">Name</Label>
                <Input
              className="mt-1"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            
              </div>
              <div>
                <Label className="text-2xs">Hypothesis</Label>
                <Textarea
              className="mt-1 w-full"
              rows={3}
              value={draft.hypothesis}
              onChange={(e) => setDraft({ ...draft, hypothesis: e.target.value })} />
            
                <p className="mt-1 text-2xs text-tertiary">
                  A hypothesis you cannot falsify with this dataset is not a hypothesis.
                </p>
              </div>
            </div>
        }

          {step === 1 &&
        <div className="grid gap-3 md:grid-cols-3">
              <div>
                <SectionLabel>Agent</SectionLabel>
                <Select
              value={draft.agentId}
              onValueChange={(v) =>
              setDraft({ ...draft, agentId: v as AgentId, datasetId: `ds_${v}_golden` })
              }>
              
                  <SelectTrigger size="sm" className="mt-1 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AGENT_LIST.map((a) =>
                <SelectItem key={a.id} value={a.id}>
                        {a.name}
                      </SelectItem>
                )}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <SectionLabel>Dataset</SectionLabel>
                <Select value={draft.datasetId} onValueChange={(v) => setDraft({ ...draft, datasetId: v })}>
                  <SelectTrigger size="sm" className="mt-1 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {datasets.
                filter((d) => d.agentId === draft.agentId).
                map((d) =>
                <SelectItem key={d.id} value={d.id}>
                          {d.name}
                        </SelectItem>
                )}
                  </SelectContent>
                </Select>
                <p className="num mt-1 text-2xs text-tertiary">{draftItems.length} items</p>
              </div>
              <div>
                <SectionLabel>Repeats</SectionLabel>
                <Select
              value={String(draft.repeats)}
              onValueChange={(v) => setDraft({ ...draft, repeats: Number(v) })}>
              
                  <SelectTrigger size="sm" className="mt-1 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[1, 2, 3, 5].map((r) =>
                <SelectItem key={r} value={String(r)}>
                        {r} × per item
                      </SelectItem>
                )}
                  </SelectContent>
                </Select>
                <p className="mt-1 text-2xs text-tertiary">Variance across repeats is reported, not hidden.</p>
              </div>
            </div>
        }

          {step === 2 &&
        <div className="space-y-2.5">
              {draft.modelIds.map((modelId, i) =>
          <div key={`${modelId}-${i}`} className="flex items-center gap-2">
                  <span className="num w-5 text-xs text-tertiary">{String.fromCharCode(65 + i)}</span>
                  <Select
              value={modelId}
              onValueChange={(v) => {
                const next = [...draft.modelIds];
                next[i] = v;
                setDraft({ ...draft, modelIds: next });
              }}>
              
                    <SelectTrigger size="sm" className="w-full max-w-[340px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LAB_MODELS.filter((mm) => draft.freeOnly ? mm.isFree : true).map((mm) =>
                <SelectItem key={mm.id} value={mm.id}>
                          {mm.displayName}
                        </SelectItem>
                )}
                    </SelectContent>
                  </Select>
                  <TierBadge tier={getLabModel(modelId).tier} />
                  {draft.modelIds.length > 2 &&
            <Button
              variant="ghost"
              size="xs"
              onClick={() =>
              setDraft({ ...draft, modelIds: draft.modelIds.filter((_, idx) => idx !== i) })
              }>
              
                      Remove
                    </Button>
            }
                </div>
          )}
              <div className="flex items-center gap-2">
                <Button
              variant="outline"
              size="xs"
              disabled={draft.modelIds.length >= 6}
              onClick={() =>
              setDraft({ ...draft, modelIds: [...draft.modelIds, labModelForClass('fast').id] })
              }>
              
                  <Plus className="mr-1 size-3" aria-hidden />
                  Variant
                </Button>
                <span className="flex items-center gap-2">
                  <Label htmlFor="free-only" className="text-2xs text-muted-foreground">
                    Free + local only
                  </Label>
                  <Switch
                id="free-only"
                size="sm"
                checked={draft.freeOnly}
                onCheckedChange={(v) => setDraft({ ...draft, freeOnly: v })} />
              
                </span>
              </div>
            </div>
        }

          {step === 3 &&
        <div className="grid gap-3 md:grid-cols-2">
              <div>
                <SectionLabel>Judge model</SectionLabel>
                <Select
              value={draft.judgeModelId}
              onValueChange={(v) => setDraft({ ...draft, judgeModelId: v })}>
              
                  <SelectTrigger size="sm" className="mt-1 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LAB_MODELS.filter((mm) => !draft.modelIds.includes(mm.id)).map((mm) =>
                <SelectItem key={mm.id} value={mm.id}>
                        {mm.displayName}
                      </SelectItem>
                )}
                  </SelectContent>
                </Select>
                <p className="mt-1 text-2xs text-tertiary">
                  The judge must differ from every model under test. No self-grading.
                </p>
              </div>
              <div className="space-y-1.5">
                <StatRow label="Mode" value="pairwise (position swapped)" />
                <StatRow label="Discard" value="position-inconsistent verdicts" />
                <StatRow label="κ threshold" value="0.60" />
                <StatRow label="Judge sees" value="rubric + tokens + skill rules" />
                <StatRow label="Judge never sees" value="model, provider, cost" />
              </div>
            </div>
        }

          {step === 4 &&
        <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-4">
                <MetricTile label="Total runs" value={flight.totalRuns} hint={`${draftItems.length} items × ${draft.repeats} × ${draft.modelIds.length}`} />
                <MetricTile
              label="Estimated cost"
              value={flight.estimatedCostCents === 0 ? '$0.00' : formatCents(flight.estimatedCostCents)}
              tone={flight.estimatedCostCents === 0 ? 'success' : 'warning'}
              hint={`${flight.paidRuns} paid calls`} />
            
                <MetricTile label="Estimated duration" value={`~${flight.estimatedMinutes}m`} hint="concurrency 4 / provider" />
                <MetricTile
              label="Min sample"
              value={requiredSample}
              hint="for a 5pp effect at 80% power"
              tone={flight.totalRuns >= requiredSample ? 'success' : 'warning'} />
            
              </div>

              {flight.quotaWarnings.length > 0 &&
          <ul className="space-y-1.5">
                  {flight.quotaWarnings.slice(0, 5).map((w) =>
            <li key={w} className="flex items-start gap-2 text-2xs text-warning">
                      <AlertTriangle className="mt-[1px] size-3 shrink-0" aria-hidden />
                      {w}
                    </li>
            )}
                </ul>
          }

              {!flight.freeOnlySafe &&
          <div className="rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/10 px-3 py-2">
                  <p className="text-xs font-medium text-warning">This run spends real money.</p>
                  <p className="num mt-0.5 text-2xs text-muted-foreground">
                    {flight.paidRuns} paid calls, {formatCents(flight.estimatedCostCents)} estimated. Confirm
                    explicitly below.
                  </p>
                </div>
          }
            </div>
        }

          <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
            <Button variant="ghost" size="sm" onClick={() => step === 0 ? setWizardOpen(false) : setStep(step - 1)}>
              {step === 0 ? 'Cancel' : 'Back'}
            </Button>
            {step < steps.length - 1 ?
          <Button size="sm" onClick={() => setStep(step + 1)}>
                Next
                <ArrowRight className="ml-1.5 size-3.5" aria-hidden />
              </Button> :

          <Button
            size="sm"
            onClick={() => {
              const id = createExperiment({
                name: draftExperiment.name,
                hypothesis: draftExperiment.hypothesis,
                agentId: draftExperiment.agentId,
                datasetId: draftExperiment.datasetId,
                variants: draftExperiment.variants,
                judge: draftExperiment.judge,
                repeats: draftExperiment.repeats,
                status: 'queued',
                freeOnly: draftExperiment.freeOnly,
                costCeilingCents: draftExperiment.costCeilingCents
              });
              setWizardOpen(false);
              setStep(0);
              startExperiment(id);
            }}>
            
                <Play className="mr-1.5 size-3.5" aria-hidden />
                {flight.freeOnlySafe ? 'Run — free' : `Confirm ${formatCents(flight.estimatedCostCents)} and run`}
              </Button>
          }
          </div>
        </Panel>
      }

      <div className="grid gap-3 lg:grid-cols-[320px_1fr]">
        <Panel title="All experiments" bodyClassName="p-0">
          <ul className="divide-y divide-[var(--border-subtle)]">
            {experiments.map((e) =>
            <li key={e.id}>
                <button
                type="button"
                onClick={() => setLabUi({ activeExperimentId: e.id })}
                className={
                'focus-ring w-full px-3.5 py-2.5 text-left transition-colors duration-120 hover:bg-overlay/60 ' + (
                e.id === experiment?.id ? 'bg-overlay' : '')
                }>
                
                  <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0 truncate text-xs font-medium">{e.name}</span>
                    <StatusBadge status={e.status} />
                  </span>
                  <span className="num mt-0.5 block text-2xs text-tertiary">
                    {AGENTS[e.agentId].name} · {e.variants.length} variants · {relativeTime(e.createdAt)}
                  </span>
                </button>
              </li>
            )}
          </ul>
        </Panel>

        {experiment &&
        <div className="min-w-0 space-y-3">
            <Panel
            title={experiment.name}
            description={experiment.hypothesis}
            actions={
            <div className="flex items-center gap-1.5">
                  <StatusBadge status={experiment.status} />
                  {experiment.status === 'running' ?
              <>
                      <Button variant="outline" size="xs" onClick={() => pauseExperiment(experiment.id, 'Paused by you')}>
                        <Pause className="mr-1 size-3" aria-hidden />
                        Pause
                      </Button>
                      <Button variant="outline" size="xs" onClick={() => cancelExperiment(experiment.id)}>
                        <Ban className="mr-1 size-3" aria-hidden />
                        Cancel
                      </Button>
                    </> :

              <Button variant="outline" size="xs" onClick={() => startExperiment(experiment.id)}>
                      <Play className="mr-1 size-3" aria-hidden />
                      {experiment.completedRuns > 0 && experiment.status !== 'done' ? 'Resume' : 'Run'}
                    </Button>
              }
                </div>
            }>
            
              <div className="grid gap-3 sm:grid-cols-4">
                <MetricTile
                label="Progress"
                value={`${Math.round(progress * 100)}%`}
                hint={`${experiment.completedRuns} / ${total} runs`} />
              
                <MetricTile
                label="Spent"
                value={
                runs.slice(0, experiment.completedRuns).reduce((s, r) => s + r.costCents, 0) === 0 ?
                '$0.00' :
                formatCents(runs.slice(0, experiment.completedRuns).reduce((s, r) => s + r.costCents, 0))
                }
                tone={experiment.freeOnly ? 'success' : 'warning'}
                hint={`ceiling ${experiment.costCeilingCents === 0 ? 'free only' : formatCents(experiment.costCeilingCents)}`} />
              
                <MetricTile
                label="Fallbacks"
                value={runs.slice(0, experiment.completedRuns).filter((r) => r.fallbackFromModelId).length}
                hint="quota substitutions recorded" />
              
                <MetricTile
                label="Repeats"
                value={experiment.repeats}
                hint="variance reported per variant" />
              
              </div>

              {experiment.pauseReason &&
            <p className="mt-3 flex items-center gap-2 text-2xs text-warning">
                  <AlertTriangle className="size-3" aria-hidden />
                  {experiment.pauseReason} — resume picks up from run {experiment.completedRuns + 1} with no duplicate spend.
                </p>
            }
            </Panel>

            <Panel
            title="Run grid"
            description="Items × variants. Idempotent run keys mean an interrupted experiment resumes exactly where it stopped.">
            
              <div className="flex flex-wrap gap-[3px]">
                {runs.slice(0, 600).map((r, i) => {
                const complete = i < experiment.completedRuns;
                const color = !complete ?
                'var(--border-subtle)' :
                r.error ?
                'var(--danger)' :
                !r.parseOk ?
                'var(--warning)' :
                r.gatesPassed ?
                'var(--success)' :
                'var(--chart-2)';
                return (
                  <span
                    key={r.id}
                    className="size-2 rounded-[2px] transition-colors duration-200"
                    style={{ background: color }}
                    title={`${r.variantKey} · ${r.itemId} · ${complete ? r.parseOk ? 'ok' : 'parse fail' : 'queued'}`} />);


              })}
              </div>
              <div className="mt-3 flex flex-wrap gap-3 text-2xs text-muted-foreground">
                {[
              ['var(--success)', 'gates passed'],
              ['var(--chart-2)', 'gate failure'],
              ['var(--warning)', 'parse failure'],
              ['var(--danger)', 'provider error'],
              ['var(--border-subtle)', 'queued']].
              map(([color, label]) =>
              <span key={label} className="flex items-center gap-1.5">
                    <span className="size-2 rounded-[2px]" style={{ background: color }} aria-hidden />
                    {label}
                  </span>
              )}
              </div>
            </Panel>

            <Panel title="Variants" bodyClassName="p-0">
              <ul className="divide-y divide-[var(--border-subtle)]">
                {experiment.variants.map((v) =>
              <li key={v.key} className="flex flex-wrap items-center gap-3 px-3.5 py-2.5">
                    <span className="num w-5 text-xs text-tertiary">{v.key}</span>
                    <ModelChip modelId={v.modelId} />
                    <span className="num text-2xs text-tertiary">
                      temp {v.params.temperature} · ctx {v.contextBudget / 1000}k · {v.fewShot}-shot
                      {v.chainOfThought ? ' · CoT' : ''}
                      {v.selfCritique ? ' · self-critique' : ''}
                    </span>
                    <span className="num ml-auto text-2xs text-muted-foreground">{v.promptVersionId}</span>
                  </li>
              )}
              </ul>
            </Panel>

            {experiment.status === 'done' &&
          <div className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-overlay px-3 py-2">
                <Check className="size-3.5 text-success" aria-hidden />
                <span className="text-xs">Finished — open Results to see the leaderboard and Pareto frontier.</span>
                <Beaker className="ml-auto size-3.5 text-tertiary" aria-hidden />
              </div>
          }
          </div>
        }
      </div>
    </LabPage>);

}