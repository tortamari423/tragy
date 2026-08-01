import { useMemo, useState } from 'react';
import { DatabaseZap, RefreshCw, Search } from 'lucide-react';
import { cn } from '../../lib/cn';
import { AGENTS, AGENT_LIST, PIPELINE_TEMPLATES } from '../../engine/agents';
import { getModel, listModels } from '../../engine/modelCatalog';
import { CLASS_META } from '../../engine/modelClasses';
import { formatResetIn } from '../../engine/quota';
import { useQuota } from '../../state/useQuota';
import { formatCents, formatLatency, formatTokens } from '../../engine/format';

import { useActivePipeline, useActiveProject, useActiveTask, useStudio } from '../../state/store';
import { AnimatedNumber } from '../primitives/AnimatedNumber';
import { Meter, SectionLabel, StatRow } from '../primitives/Bits';
import { EmptyState } from '../primitives/EmptyState';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/Select';
import type { QualityDial } from '../../engine/types';

export function FilesPanel() {
  const project = useActiveProject();
  const files = useStudio((s) => s.files);
  const reindex = useStudio((s) => s.reindex);
  const reindexing = useStudio((s) => s.ui.reindexing);
  const [query, setQuery] = useState('');

  const scoped = files.filter((f) => f.projectId === project.id);
  const filtered = useMemo(
    () =>
    (query ? scoped.filter((f) => f.path.toLowerCase().includes(query.toLowerCase())) : scoped).
    slice().
    sort((a, b) => Number(b.stale) - Number(a.stale) || a.path.localeCompare(b.path)),
    [query, scoped]
  );
  const stale = scoped.filter((f) => f.stale).length;

  if (scoped.length === 0) {
    return (
      <EmptyState
        compact
        icon={Search}
        title="Nothing indexed"
        description="This project has no file index yet. Index it to unlock retrieval and dedupe."
        action={
        <Button size="sm" onClick={() => void reindex()}>
            Index project
          </Button>
        } />);


  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="num text-2xs text-muted-foreground">
          {scoped.length} files · {stale} stale
        </span>
        <Button
          size="xs"
          variant="outline"
          onClick={() => void reindex()}
          disabled={Boolean(reindexing)}
          className="gap-1">
          
          <RefreshCw className={cn('size-3', reindexing && 'animate-spin')} aria-hidden />
          Re-index
        </Button>
      </div>

      {reindexing &&
      <div>
          <Meter value={reindexing.done} max={reindexing.total} />
          <p className="num mt-1 text-2xs text-tertiary">
            {reindexing.done}/{reindexing.total} files · unchanged files skipped by hash
          </p>
        </div>
      }

      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Filter by path"
        className="h-7 text-xs"
        aria-label="Filter files" />
      

      <ul className="space-y-0.5">
        {filtered.slice(0, 80).map((file) =>
        <li
          key={file.id}
          className="flex items-baseline gap-2 rounded-md px-1.5 py-1 hover:bg-overlay/60">
          
            <span
            className={cn(
              'mt-[6px] size-1.5 shrink-0 rounded-full',
              file.stale ? 'bg-warning' : 'bg-success/60'
            )}
            aria-hidden
            title={file.stale ? 'Stale — will be re-summarised' : 'Fresh'} />
          
            <span className="min-w-0 flex-1">
              <span className="block truncate font-mono text-2xs">{file.path}</span>
              <span className="block truncate text-2xs text-tertiary">{file.summary}</span>
            </span>
            <span className="num shrink-0 text-2xs text-tertiary">{formatTokens(file.tokens)}</span>
          </li>
        )}
      </ul>
      {filtered.length > 80 &&
      <p className="text-2xs text-tertiary">Showing 80 of {filtered.length} matches.</p>
      }
    </div>);

}

export function TokensPanel() {
  const pipeline = useActivePipeline();
  if (!pipeline || pipeline.steps.every((s) => s.status === 'queued')) {
    return (
      <EmptyState
        compact
        icon={DatabaseZap}
        title="No run to measure"
        description="Token in/out/cached splits appear here per step as soon as a pipeline runs." />);


  }

  const max = Math.max(
    ...pipeline.steps.map((s) => s.tokensIn + s.tokensOut + s.cachedTokens),
    1
  );

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-3 text-2xs text-tertiary">
        <span className="flex items-center gap-1">
          <span className="size-2 rounded-sm bg-chart-2" aria-hidden /> in
        </span>
        <span className="flex items-center gap-1">
          <span className="size-2 rounded-sm bg-chart-1" aria-hidden /> out
        </span>
        <span className="flex items-center gap-1">
          <span className="size-2 rounded-sm bg-success" aria-hidden /> cached
        </span>
      </div>
      <ul className="space-y-2">
        {pipeline.steps.
        filter((s) => s.status !== 'queued').
        map((step) => {
          const total = step.tokensIn + step.tokensOut + step.cachedTokens;
          return (
            <li key={step.id}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-xs">{AGENTS[step.agent].name}</span>
                  <span className="num shrink-0 text-2xs text-muted-foreground">
                    {formatTokens(total)}
                  </span>
                </div>
                <div className="mt-1 flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
                  <span
                  className="h-full bg-chart-2"
                  style={{ width: `${step.tokensIn / max * 100}%` }} />
                
                  <span
                  className="h-full bg-chart-1"
                  style={{ width: `${step.tokensOut / max * 100}%` }} />
                
                  <span
                  className="h-full bg-success"
                  style={{ width: `${step.cachedTokens / max * 100}%` }} />
                
                </div>
                <p className="num mt-0.5 text-2xs text-tertiary">
                  {formatTokens(step.tokensIn)} in · {formatTokens(step.tokensOut)} out
                  {step.cachedTokens > 0 && ` · ${formatTokens(step.cachedTokens)} cached`}
                  {step.latencyMs > 0 && ` · ${formatLatency(step.latencyMs)}`}
                </p>
              </li>);

        })}
      </ul>
    </div>);

}

export function QuotaPanel() {
  const usage = useStudio((s) => s.usage);
  const cacheStats = useStudio((s) => s.cacheStats);
  const setUi = useStudio((s) => s.setUi);
  const task = useActiveTask();
  const snapshot = useQuota();

  const taskRequests = task ? usage.filter((u) => u.taskId === task.id).length : 0;
  const perAgent = new Map<string, number>();
  for (const u of usage) perAgent.set(u.agent, (perAgent.get(u.agent) ?? 0) + 1);
  const agents = [...perAgent.entries()].
  map(([agent, requests]) => ({ agent, requests })).
  sort((a, b) => b.requests - a.requests).
  slice(0, 6);
  const maxAgent = agents[0]?.requests ?? 1;

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-[var(--border-subtle)] bg-raised px-2.5 py-2">
        <p className="text-2xs uppercase tracking-[0.08em] text-tertiary">This task</p>
        <p className="num mt-0.5 text-xl font-semibold">
          <AnimatedNumber value={taskRequests} format={(v) => `${Math.round(v)} req`} />
        </p>
        <p className="num text-2xs text-tertiary">
          {formatTokens(task?.tokensIn ?? 0)} in · {formatTokens(task?.tokensOut ?? 0)} out ·{' '}
          {formatCents(0)}
        </p>
      </div>

      <div>
        <SectionLabel>Requests per agent · all time</SectionLabel>
        <ul className="mt-1.5 space-y-1.5">
          {agents.map((row) =>
          <li key={row.agent}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-xs">
                  {AGENTS[row.agent as keyof typeof AGENTS].name}
                </span>
                <span className="num shrink-0 text-2xs text-muted-foreground">{row.requests}</span>
              </div>
              <Meter value={row.requests} max={maxAgent} className="mt-1" />
            </li>
          )}
        </ul>
      </div>

      <div className="rounded-lg border border-[var(--border-subtle)] bg-raised px-2.5 py-2">
        <StatRow label="Requests today" value={snapshot.requestsUsedToday} />
        <StatRow label="Remaining" value={snapshot.requestsRemainingToday} />
        <StatRow label="Resets in" value={formatResetIn(snapshot.resetAt)} />
        <StatRow
          label="Projected exhaustion"
          value={
          snapshot.projectedExhaustionAt ? formatResetIn(snapshot.projectedExhaustionAt) : 'not today'
          } />
        
        <StatRow label="Spend" value={`${formatCents(0)} · FREE`} />
        <StatRow
          label="Saved by cache"
          value={
          <span className="text-success">
              {snapshot.requestsSavedByCache} req · {formatTokens(cacheStats.tokensSaved)} tok
            </span>
          } />
        
      </div>

      <Button variant="outline" size="sm" className="w-full" onClick={() => setUi({ costDrawerOpen: true })}>
        Open quota analytics
      </Button>
    </div>);

}

const DIALS: {id: QualityDial;label: string;hint: string;}[] = [
{ id: 'economy', label: 'Economy', hint: 'floors −1' },
{ id: 'balanced', label: 'Balanced', hint: 'agent defaults' },
{ id: 'maximum', label: 'Maximum', hint: 'floors +1' }];


export function PipelinePanel() {
  const settings = useStudio((s) => s.settings);
  const setSettings = useStudio((s) => s.setSettings);
  const ui = useStudio((s) => s.ui);
  const pipeline = useActivePipeline();
  const mode = ui.composerMode ?? pipeline?.mode ?? 'component';
  const template = PIPELINE_TEMPLATES[mode];

  return (
    <div className="space-y-3">
      <div>
        <SectionLabel>Template</SectionLabel>
        <div className="mt-1.5 rounded-lg border border-[var(--border-subtle)] bg-raised px-2.5 py-2">
          <p className="text-xs font-medium">{template.name}</p>
          <p className="mt-0.5 text-2xs text-muted-foreground">{template.description}</p>
          <ol className="mt-1.5 flex flex-wrap items-center gap-1">
            {template.steps.map((step, index) =>
            <li key={step.agent} className="flex items-center gap-1">
                {index > 0 && <span className="text-2xs text-tertiary">→</span>}
                <span className="rounded border border-[var(--border-subtle)] px-1.5 text-2xs text-muted-foreground">
                  {AGENTS[step.agent].name}
                </span>
              </li>
            )}
          </ol>
        </div>
      </div>

      <div>
        <SectionLabel>Quality dial</SectionLabel>
        <div className="mt-1.5 grid grid-cols-3 gap-1">
          {DIALS.map((dial) =>
          <button
            key={dial.id}
            type="button"
            onClick={() => setSettings({ dial: dial.id })}
            aria-pressed={settings.dial === dial.id}
            className={cn(
              'focus-ring rounded-lg border px-2 py-1.5 text-left transition-colors duration-120',
              settings.dial === dial.id ?
              'border-primary bg-primary/12' :
              'border-[var(--border-subtle)] hover:bg-overlay'
            )}>
            
              <span className="block text-2xs font-medium">{dial.label}</span>
              <span className="block text-2xs text-tertiary">{dial.hint}</span>
            </button>
          )}
        </div>
      </div>

      <div>
        <SectionLabel>Model per agent</SectionLabel>
        <ul className="mt-1.5 space-y-1.5">
          {AGENT_LIST.filter((a) => !a.internal).map((agent) => {
            const override = settings.modelOverrides[agent.id];
            return (
              <li key={agent.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-xs">{agent.name}</span>
                <Select
                  value={override ?? 'auto'}
                  onValueChange={(value) => {
                    const next = { ...settings.modelOverrides };
                    if (value === 'auto') delete next[agent.id];else
                    next[agent.id] = value;
                    setSettings({ modelOverrides: next });
                  }}>
                  
                  <SelectTrigger size="sm" className="w-[164px] shrink-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Router decides</SelectItem>
                    {listModels().map((model) =>
                    <SelectItem key={model.id} value={model.id}>
                        {model.displayName} · {CLASS_META[model.modelClass].token}
                      </SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </li>);

          })}
        </ul>
        <p className="mt-1.5 text-2xs text-tertiary">
          Overrides bypass the router. The rationale on each step will say so.
        </p>
      </div>

      {pipeline &&
      <div className="rounded-lg border border-[var(--border-subtle)] bg-raised px-2.5 py-2">
          <StatRow label="Steps" value={`${pipeline.steps.filter((s) => s.status === 'done').length}/${pipeline.steps.length}`} />
          <StatRow
          label="Requests spent"
          value={pipeline.steps.filter((s) => s.status === 'done' && !s.cacheHit).length} />
        
          <StatRow label="Run cost" value={`${formatCents(0)} · FREE`} />
          <StatRow
          label="Models used"
          value={
          [...new Set(pipeline.steps.filter((s) => s.modelId).map((s) => getModel(s.modelId).displayName))].
          length || '—'
          } />
        
        </div>
      }
    </div>);

}