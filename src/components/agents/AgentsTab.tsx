import { useMemo, useState } from 'react';
import { Bot, GitBranch, ListTree } from 'lucide-react';
import { cn } from '../../lib/cn';
import { AGENTS } from '../../engine/agents';
import { defaultModelForClass, getModel, listModels } from '../../engine/modelCatalog';
import { CLASS_META } from '../../engine/modelClasses';
import { formatCents, formatTokens } from '../../engine/format';
import { useActivePipeline, useStudio } from '../../state/store';
import { EmptyState } from '../primitives/EmptyState';
import { AgentAvatar, SectionLabel, StatusDot } from '../primitives/Bits';
import { Button } from '../ui/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle } from
'../ui/Dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/Select';
import { StepCard } from './StepCard';
import type { PipelineStep } from '../../engine/types';

export function AgentsTab() {
  const pipeline = useActivePipeline();
  const setUi = useStudio((s) => s.setUi);
  const replay = useStudio((s) => s.replay);
  const [view, setView] = useState<'timeline' | 'dag'>('timeline');
  const [replayStep, setReplayStep] = useState<PipelineStep | null>(null);
  const [replayModel, setReplayModel] = useState(() => defaultModelForClass('reasoning').id);

  const levels = useMemo(() => {
    if (!pipeline) return [];
    const map = new Map<string, number>();
    const result: PipelineStep[][] = [];
    for (const step of pipeline.steps) {
      const depth = step.dependsOn.length ?
      Math.max(...step.dependsOn.map((d) => (map.get(d) ?? 0) + 1)) :
      0;
      map.set(step.agent, depth);
      result[depth] = [...(result[depth] ?? []), step];
    }
    return result.filter(Boolean);
  }, [pipeline]);

  if (!pipeline) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <EmptyState
          icon={Bot}
          title="No pipeline running"
          description="Every step an agent takes is recorded here — the model chosen, why the router chose it, the exact context bundle, tokens, cost and cache status."
          action={
          <Button size="sm" variant="outline" onClick={() => setUi({ activeTab: 'chat' })}>
              Start a task
            </Button>
          } />
        
      </div>);

  }

  const cacheHits = pipeline.steps.filter((s) => s.cacheHit).length;
  const totalTokens = pipeline.steps.reduce((s, step) => s + step.tokensIn + step.tokensOut, 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] px-4 py-2">
        <span className="text-sm font-medium">{pipeline.template}</span>
        <span className="num text-2xs text-tertiary">
          {pipeline.steps.filter((s) => s.status === 'done').length}/{pipeline.steps.length} steps ·{' '}
          {formatTokens(totalTokens)} tokens · {formatCents(pipeline.totalCostCents)}
          {cacheHits > 0 && ` · ${cacheHits} cache hit${cacheHits === 1 ? '' : 's'}`}
        </span>
        {pipeline.quality &&
        <span
          className={cn(
            'rounded-full border px-2 py-[2px] text-2xs',
            pipeline.quality.passed ?
            'border-[var(--success)]/40 text-success' :
            'border-[var(--warning)]/40 text-warning'
          )}>
          
            quality pass {pipeline.quality.pass} · {pipeline.quality.passed ? 'passing' : 'fixes required'}
          </span>
        }
        <span className="flex-1" />
        <div className="flex items-center gap-0.5 rounded-lg border border-[var(--border-subtle)] p-0.5">
          {
          [
          { id: 'timeline' as const, label: 'Timeline', icon: ListTree },
          { id: 'dag' as const, label: 'DAG', icon: GitBranch }].

          map((option) =>
          <button
            key={option.id}
            type="button"
            onClick={() => setView(option.id)}
            aria-pressed={view === option.id}
            className={cn(
              'focus-ring flex items-center gap-1 rounded-md px-2 py-1 text-2xs transition-colors duration-120',
              view === option.id ? 'bg-overlay text-foreground' : 'text-muted-foreground'
            )}>
            
              <option.icon className="size-3" aria-hidden />
              {option.label}
            </button>
          )}
        </div>
      </div>

      <div className="scrollbar-slim min-h-0 flex-1 overflow-y-auto p-4">
        {view === 'timeline' ?
        <ol className="mx-auto max-w-[820px] space-y-3">
            {pipeline.steps.map((step) =>
          <StepCard key={step.id} step={step} onReplay={setReplayStep} />
          )}
          </ol> :

        <div className="mx-auto max-w-[980px]">
            <SectionLabel>Execution graph · steps on the same level have no dependency</SectionLabel>
            <div className="mt-3 flex items-start gap-3 overflow-x-auto pb-2">
              {levels.map((level, index) =>
            <div key={index} className="flex items-center gap-3">
                  <div className="flex min-w-[190px] flex-col gap-2">
                    {level.map((step) =>
                <div
                  key={step.id}
                  className={cn(
                    'rounded-xl border bg-raised px-2.5 py-2',
                    step.status === 'running' ? 'border-primary/50' : 'border-[var(--border-subtle)]'
                  )}>
                  
                        <div className="flex items-center gap-2">
                          <StatusDot status={step.status} />
                          <AgentAvatar agent={step.agent} size="sm" accent={AGENTS[step.agent].accent} />
                          <span className="truncate text-xs">{AGENTS[step.agent].name}</span>
                        </div>
                        <p className="num mt-1 text-2xs text-tertiary">
                          {step.modelId ? getModel(step.modelId).displayName : 'router pending'}
                        </p>
                        <p className="num text-2xs text-tertiary">
                          {formatTokens(step.tokensIn + step.tokensOut)} tok ·{' '}
                          {formatCents(step.costCents, { precise: true })}
                        </p>
                      </div>
                )}
                  </div>
                  {index < levels.length - 1 &&
              <span className="text-tertiary" aria-hidden>
                      →
                    </span>
              }
                </div>
            )}
            </div>

            {pipeline.quality &&
          <div className="mt-5 rounded-xl border border-[var(--border-subtle)] bg-raised p-3">
                <SectionLabel>Fix list from Quality Review</SectionLabel>
                {pipeline.quality.fixes.length === 0 ?
            <p className="mt-1.5 text-xs text-success">
                    Nothing outstanding — every dimension cleared its threshold.
                  </p> :

            <ul className="mt-1.5 space-y-1">
                    {pipeline.quality.fixes.map((fix) =>
              <li key={fix.issue} className="flex items-baseline gap-2 text-xs">
                        <span className="rounded border border-[var(--border-subtle)] px-1.5 text-2xs text-muted-foreground">
                          {AGENTS[fix.agent].name}
                        </span>
                        <span className="text-muted-foreground">{fix.issue}</span>
                      </li>
              )}
                  </ul>
            }
              </div>
          }
          </div>
        }
      </div>

      <Dialog open={Boolean(replayStep)} onOpenChange={(open) => !open && setReplayStep(null)}>
        <DialogContent className="max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Replay step on another model</DialogTitle>
            <DialogDescription>
              Re-runs only {replayStep ? AGENTS[replayStep.agent].name : 'this step'} with the same context
              bundle. The rest of the pipeline is untouched.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Select value={replayModel} onValueChange={setReplayModel}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {listModels().map((model) =>
                <SelectItem key={model.id} value={model.id}>
                    {model.displayName} · {CLASS_META[model.modelClass].token} · {model.limits.rpd}{' '}
                    requests/day
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
            {replayStep &&
            <p className="text-2xs text-tertiary">
                Original run: {getModel(replayStep.modelId).displayName} · 1 free-tier request ·{' '}
                {formatCents(0)}
              </p>
            }
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setReplayStep(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (!replayStep) return;
                const agent = replayStep.agent;
                setReplayStep(null);
                void replay(agent, replayModel);
              }}>
              
              Replay step
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>);

}