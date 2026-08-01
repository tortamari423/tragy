import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Crown, GitFork, Play, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { LabPage } from '../../components/lab/LabShell';
import {
  CostCell,
  GateStrip,
  LatencyCell,
  MetricTile,
  ModelChip,
  TierBadge,
  TokenCell } from
'../../components/lab/LabBits';
import { Panel } from '../../components/primitives/Panel';
import { SectionLabel } from '../../components/primitives/Bits';
import { Button } from '../../components/ui/Button';
import { Textarea } from '../../components/ui/Textarea';
import { Label } from '../../components/ui/Label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue } from
'../../components/ui/Select';
import { AGENT_LIST, AGENTS } from '../../engine/agents';
import { formatCents, hash } from '../../engine/format';
import { LAB_MODELS, getLabModel, labModelForClass } from '../../engine/lab/providers';
import { deriveRun } from '../../engine/lab/simulate';
import type { AgentId } from '../../engine/types';
import type { DatasetItem, Experiment, LabRun, VariantSpec } from '../../engine/lab/types';
import { useLab } from '../../state/labStore';

const COLUMN_KEYS = ['A', 'B', 'C', 'D'];

const baseParams = {
  temperature: 0.2,
  topP: 1,
  maxTokens: 2048,
  stop: [] as string[],
  seed: 7,
  reasoningEffort: 'none' as const,
  thinkingBudget: 0
};

export function LabPlaygroundPage() {
  const ui = useLab((s) => s.ui);
  const setLabUi = useLab((s) => s.setLabUi);
  const promptVersions = useLab((s) => s.promptVersions);
  const datasets = useLab((s) => s.datasets);
  const addDatasetItem = useLab((s) => s.addDatasetItem);
  const forkPromptVersion = useLab((s) => s.forkPromptVersion);
  const promotePromptVersion = useLab((s) => s.promotePromptVersion);
  const notify = useLab((s) => s.notify);

  const [agentId, setAgentId] = useState<AgentId>('component');
  const [progress, setProgress] = useState(1);
  const [streaming, setStreaming] = useState(false);
  const [diffPair, setDiffPair] = useState<[string, string] | null>(null);
  const rafRef = useRef<number | null>(null);

  const columns = ui.playgroundColumns;
  const input = ui.playgroundInput;

  const agentVersions = promptVersions.filter((p) => p.agentId === agentId && p.status !== 'archived');

  /* An ephemeral experiment — the playground is just a 1-item experiment. */
  const { runs, item } = useMemo(() => {
    const pgItem: DatasetItem = {
      id: `pg_${hash(input)}`,
      datasetId: 'playground',
      input,
      contextBundle: 'live project context',
      expected: null,
      tags: ['playground'],
      difficulty: 3,
      source: 'playground',
      isFrozen: false
    };
    const variants: VariantSpec[] = columns.map((c) => ({
      key: c.key,
      label: getLabModel(c.modelId).displayName,
      modelId: c.modelId,
      promptVersionId:
      agentVersions.find((v) => v.id === c.promptVersionId)?.id ?? agentVersions[0]?.id ?? c.promptVersionId,
      params: { ...baseParams, seed: ui.playgroundSeeded ? 7 : ui.playgroundRunId },
      contextBudget: 6000,
      fewShot: 1,
      chainOfThought: false,
      selfCritique: false,
      ordering: 'relevance-first'
    }));
    const experiment: Experiment = {
      id: `pg_run_${ui.playgroundRunId}`,
      name: 'playground',
      hypothesis: '',
      agentId,
      datasetId: 'playground',
      variants,
      judge: { mode: 'pairwise', judgeModelId: labModelForClass('reasoning').id, positionSwap: true, kappaThreshold: 0.6 },
      repeats: 1,
      status: 'done',
      freeOnly: true,
      costCeilingCents: 0,
      createdAt: Date.now(),
      finishedAt: null,
      completedRuns: 0,
      pauseReason: null
    };
    return {
      item: pgItem,
      runs: variants.map((v) => deriveRun(experiment, v, pgItem, 0))
    };
  }, [agentId, columns, input, ui.playgroundRunId, ui.playgroundSeeded, agentVersions]);

  const maxLatency = Math.max(...runs.map((r) => r.latencyMs), 1);

  /* synchronized streaming — one shared clock, each column advances at its own rate */
  useEffect(() => {
    if (!streaming) return;
    const started = performance.now();
    const duration = 2400;
    const tick = () => {
      const elapsed = performance.now() - started;
      const next = Math.min(1, elapsed / duration);
      setProgress(next);
      if (next < 1) rafRef.current = requestAnimationFrame(tick);else
      setStreaming(false);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [streaming, ui.playgroundRunId]);

  const run = () => {
    setLabUi({ playgroundRunId: ui.playgroundRunId + 1 });
    setProgress(0);
    setStreaming(true);
  };

  const columnProgress = (r: LabRun) => {
    const share = r.latencyMs / maxLatency;
    return Math.max(0, Math.min(1, progress / share));
  };

  const totalCost = runs.reduce((s, r) => s + r.costCents, 0);
  const freeColumns = runs.filter((r) => getLabModel(r.modelId).isFree).length;

  const addColumn = () => {
    if (columns.length >= 4) return;
    const key = COLUMN_KEYS[columns.length];
    setLabUi({
      playgroundColumns: [
      ...columns,
      { key, modelId: labModelForClass('fast').id, promptVersionId: agentVersions[0]?.id ?? 'pv_component_2' }]

    });
  };

  const removeColumn = (key: string) => {
    if (columns.length <= 2) return;
    setLabUi({ playgroundColumns: columns.filter((c) => c.key !== key) });
  };

  const saveToDataset = () => {
    const dataset = datasets.find((d) => d.agentId === agentId && d.kind === 'golden');
    if (!dataset) return;
    addDatasetItem({
      datasetId: dataset.id,
      input,
      contextBundle: 'captured from playground',
      expected: null,
      tags: ['playground'],
      difficulty: 3,
      source: 'playground',
      isFrozen: false
    });
    notify(`Saved to “${dataset.name}”. This is how the golden set grows.`);
  };

  const diffRuns = diffPair ?
  [runs.find((r) => r.variantKey === diffPair[0]), runs.find((r) => r.variantKey === diffPair[1])] :
  null;

  return (
    <LabPage
      title="Playground"
      description="One input, up to four variants, synchronized streaming. Every column shows what it cost, how fast it was, and whether it survived the free deterministic gates."
      actions={
      <>
          <Button variant="outline" size="sm" onClick={() => setLabUi({ playgroundSeeded: !ui.playgroundSeeded })}>
            {ui.playgroundSeeded ? 'Seed locked' : 'Seed free'}
          </Button>
          <Button variant="outline" size="sm" onClick={addColumn} disabled={columns.length >= 4}>
            <Plus className="mr-1.5 size-3.5" aria-hidden />
            Variant
          </Button>
          <Button size="sm" onClick={run}>
            <Play className="mr-1.5 size-3.5" aria-hidden />
            Run all
          </Button>
        </>
      }>
      
      <div className="mb-3 grid gap-3 lg:grid-cols-[1fr_320px]">
        <Panel title="Shared input" description="Every column receives exactly this input and context bundle.">
          <div className="flex flex-wrap items-center gap-2 pb-2.5">
            <Label className="text-2xs uppercase tracking-[0.08em] text-tertiary">Agent</Label>
            <Select value={agentId} onValueChange={(v) => setAgentId(v as AgentId)}>
              <SelectTrigger size="sm" className="w-[200px]">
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
            <span className="text-2xs text-muted-foreground">{AGENTS[agentId].role}</span>
          </div>
          <Textarea
            value={input}
            onChange={(e) => setLabUi({ playgroundInput: e.target.value })}
            rows={4}
            className="w-full"
            aria-label="Playground input" />
          
          <div className="mt-2.5 flex flex-wrap gap-2">
            <Button variant="outline" size="xs" onClick={saveToDataset}>
              <Save className="mr-1.5 size-3" aria-hidden />
              Save as dataset item
            </Button>
            <Button variant="outline" size="xs" onClick={run}>
              <RotateCcw className="mr-1.5 size-3" aria-hidden />
              Rerun {ui.playgroundSeeded ? 'with seed' : ''}
            </Button>
            <Button
              variant="outline"
              size="xs"
              onClick={() => forkPromptVersion(agentId, agentVersions[0]?.id ?? null)}>
              
              <GitFork className="mr-1.5 size-3" aria-hidden />
              Fork prompt
            </Button>
          </div>
        </Panel>

        <Panel title="Live ticker" description="What this comparison is costing right now.">
          <div className="grid grid-cols-2 gap-2">
            <MetricTile
              label="Run cost"
              value={totalCost === 0 ? '$0.00' : formatCents(totalCost, { precise: true })}
              tone={totalCost === 0 ? 'success' : 'warning'}
              hint={`${freeColumns}/${runs.length} columns free`} />
            
            <MetricTile
              label="Tokens"
              value={runs.reduce((s, r) => s + r.tokensIn + r.tokensOut, 0).toLocaleString()}
              hint="in + out across columns" />
            
          </div>
          <div className="mt-2.5">
            <SectionLabel>Free quota impact</SectionLabel>
            <ul className="mt-1.5 space-y-1">
              {runs.map((r) => {
                const model = getLabModel(r.modelId);
                return (
                  <li key={r.variantKey} className="num flex items-center justify-between text-2xs">
                    <span className="truncate text-muted-foreground">{model.displayName}</span>
                    <span className="tabular-nums text-tertiary">
                      {model.freeRpd ? `1 / ${model.freeRpd} rpd` : 'unmetered'}
                    </span>
                  </li>);

              })}
            </ul>
          </div>
        </Panel>
      </div>

      <div
        className="grid gap-3"
        style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}>
        
        {runs.map((r) => {
          const model = getLabModel(r.modelId);
          const p = columnProgress(r);
          const shown = r.output.slice(0, Math.floor(r.output.length * p));
          const done = p >= 1;
          const tps = Math.round(r.tokensOut / (r.latencyMs / 1000));
          return (
            <Panel
              key={r.variantKey}
              className="min-w-0"
              bodyClassName="p-0"
              title={`Column ${r.variantKey}`}
              actions={
              columns.length > 2 &&
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={() => removeColumn(r.variantKey)}
                aria-label={`Remove column ${r.variantKey}`}>
                
                    <Trash2 className="size-3" aria-hidden />
                  </Button>

              }>
              
              <div className="border-b border-[var(--border-subtle)] px-3.5 py-2.5">
                <Select
                  value={columns.find((c) => c.key === r.variantKey)?.modelId ?? r.modelId}
                  onValueChange={(v) =>
                  setLabUi({
                    playgroundColumns: columns.map((c) => c.key === r.variantKey ? { ...c, modelId: v } : c)
                  })
                  }>
                  
                  <SelectTrigger size="sm" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LAB_MODELS.map((mm) =>
                    <SelectItem key={mm.id} value={mm.id}>
                        {mm.displayName}
                      </SelectItem>
                    )}
                  </SelectContent>
                </Select>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <TierBadge tier={model.tier} />
                  {r.fallbackFromModelId &&
                  <span className="rounded border border-[var(--warning)]/40 px-1 text-2xs text-warning">
                      fell back from {getLabModel(r.fallbackFromModelId).displayName}
                    </span>
                  }
                  <span
                    className="rounded border px-1 text-2xs"
                    style={{
                      color: r.parseOk ? 'var(--success)' : 'var(--danger)',
                      borderColor: `color-mix(in oklab, ${r.parseOk ? 'var(--success)' : 'var(--danger)'} 40%, transparent)`
                    }}>
                    
                    {r.parseOk ? r.repairUsed ? 'parsed (1 repair)' : 'parsed' : 'parse failed'}
                  </span>
                </div>
              </div>

              <dl className="grid grid-cols-3 gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
                <div>
                  <dt className="text-2xs text-tertiary">Latency</dt>
                  <dd><LatencyCell ttft={r.ttftMs} total={r.latencyMs} /></dd>
                </div>
                <div>
                  <dt className="text-2xs text-tertiary">Throughput</dt>
                  <dd className="num text-xs font-medium tabular-nums">{tps} tok/s</dd>
                </div>
                <div>
                  <dt className="text-2xs text-tertiary">Cost</dt>
                  <dd><CostCell cents={r.costCents} budgetCents={5000} /></dd>
                </div>
                <div className="col-span-3">
                  <dt className="sr-only">Tokens</dt>
                  <dd><TokenCell tin={r.tokensIn} tout={r.tokensOut} /></dd>
                </div>
              </dl>

              <div className="border-b border-[var(--border-subtle)] px-3.5 py-2.5">
                <SectionLabel className="mb-1.5">Deterministic gates</SectionLabel>
                {done ?
                <GateStrip gates={r.gates} /> :

                <p className="text-2xs text-tertiary">Gates run after the stream completes.</p>
                }
              </div>

              <pre className="scrollbar-slim max-h-[320px] overflow-auto px-3.5 py-2.5 font-mono text-2xs leading-relaxed text-muted-foreground">
                <code>
                  {shown}
                  {!done && <span className="animate-shimmer text-primary">▍</span>}
                </code>
              </pre>

              <div className="flex flex-wrap gap-1.5 border-t border-[var(--border-subtle)] px-3.5 py-2.5">
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    const other = runs.find((x) => x.variantKey !== r.variantKey);
                    if (other) setDiffPair([r.variantKey, other.variantKey]);
                  }}>
                  
                  <Copy className="mr-1 size-3" aria-hidden />
                  Diff
                </Button>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    const version = agentVersions[0];
                    if (version) promotePromptVersion(version.id);
                  }}>
                  
                  <Crown className="mr-1 size-3" aria-hidden />
                  Promote
                </Button>
              </div>
            </Panel>);

        })}
      </div>

      {diffRuns && diffRuns[0] && diffRuns[1] &&
      <Panel
        className="mt-3"
        title={`Diff — column ${diffRuns[0].variantKey} vs ${diffRuns[1].variantKey}`}
        description={`Same input “${item.input.slice(0, 60)}…”, different variant.`}
        actions={
        <Button variant="ghost" size="xs" onClick={() => setDiffPair(null)}>
              Close
            </Button>
        }>
        
          <div className="grid gap-3 md:grid-cols-2">
            {diffRuns.map((r) =>
          <div key={r!.id} className="min-w-0">
                <div className="mb-1.5 flex items-center gap-2">
                  <span className="text-xs font-medium">Column {r!.variantKey}</span>
                  <ModelChip modelId={r!.modelId} />
                </div>
                <pre className="scrollbar-slim max-h-[260px] overflow-auto rounded-lg border border-[var(--border-subtle)] bg-overlay p-2.5 font-mono text-2xs leading-relaxed">
                  <code>{r!.output}</code>
                </pre>
              </div>
          )}
          </div>
        </Panel>
      }
    </LabPage>);

}