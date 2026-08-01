import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, DatabaseZap, Cpu, Repeat, Timer } from 'lucide-react';
import { cn } from '../../lib/cn';
import { AGENTS } from '../../engine/agents';
import { formatCents, formatLatency, formatTokens } from '../../engine/format';
import { getModel } from '../../engine/modelCatalog';
import { AgentAvatar, SectionLabel, StatusDot } from '../primitives/Bits';
import { Button } from '../ui/Button';
import type { PipelineStep } from '../../engine/types';

export function StepCard({
  step,
  onReplay



}: {step: PipelineStep;onReplay: (step: PipelineStep) => void;}) {
  const [open, setOpen] = useState(false);
  const def = AGENTS[step.agent];
  const model = step.modelId ? getModel(step.modelId) : null;

  return (
    <li className="relative pl-7">
      <span
        className="absolute left-[9px] top-6 h-[calc(100%-12px)] w-px bg-[var(--border-subtle)]"
        aria-hidden />
      
      <span
        className="absolute left-[5px] top-3 flex size-2.5 items-center justify-center rounded-full border border-[var(--border-strong)] bg-base"
        aria-hidden>
        
        <StatusDot status={step.status} />
      </span>

      <div
        className={cn(
          'rounded-xl border bg-raised transition-colors duration-200',
          step.status === 'running' ? 'border-primary/45' : 'border-[var(--border-subtle)]'
        )}>
        
        <div className="flex flex-wrap items-center gap-2 px-3 py-2">
          <AgentAvatar agent={step.agent} accent={def.accent} />
          <span className="text-sm font-medium">{def.name}</span>
          {step.pass > 1 && step.pass < 90 &&
          <span className="num rounded bg-warning/15 px-1.5 text-2xs text-warning">
              fix pass {step.pass}
            </span>
          }
          {step.pass === 99 &&
          <span className="num rounded bg-primary/15 px-1.5 text-2xs text-primary">replay</span>
          }
          {step.cacheHit &&
          <span className="flex items-center gap-1 rounded bg-success/15 px-1.5 text-2xs text-success">
              <DatabaseZap className="size-2.5" aria-hidden />
              cache {step.cacheHit}
            </span>
          }
          <span className="flex-1" />
          {model &&
          <span className="flex items-center gap-1 rounded border border-[var(--border-subtle)] px-1.5 py-[1px] text-2xs text-muted-foreground">
              <Cpu className="size-2.5" aria-hidden />
              {model.displayName}
            </span>
          }
          <Button
            variant="ghost"
            size="xs"
            onClick={() => onReplay(step)}
            disabled={step.status !== 'done'}
            className="gap-1 text-muted-foreground">
            
            <Repeat className="size-3" aria-hidden />
            Replay
          </Button>
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-label={open ? 'Collapse step detail' : 'Expand step detail'}
            className="focus-ring rounded p-0.5 text-tertiary hover:text-foreground">
            
            <ChevronDown
              className={cn('size-3.5 transition-transform duration-200', open && 'rotate-180')}
              aria-hidden />
            
          </button>
        </div>

        <div className="border-t border-[var(--border-subtle)] px-3 py-2">
          <p className="text-xs text-muted-foreground">{step.headline || def.role}</p>
          {step.route &&
          <p className="mt-1 text-2xs text-tertiary">
              <span className="text-muted-foreground">Why this model: </span>
              {step.route.rationale}
            </p>
          }
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-tertiary">
            <span className="num">
              context {formatTokens(step.contextBundle?.totalTokens ?? 0)}/
              {formatTokens(step.contextBundle?.budget ?? 0)}
            </span>
            <span className="num">in {formatTokens(step.tokensIn)}</span>
            <span className="num">out {formatTokens(step.tokensOut)}</span>
            <span className="num">{formatCents(step.costCents, { precise: true })}</span>
            {step.latencyMs > 0 &&
            <span className="num flex items-center gap-1">
                <Timer className="size-2.5" aria-hidden />
                {formatLatency(step.latencyMs)}
              </span>
            }
            {step.route && <span>complexity {step.route.complexity}/5 · floor {step.route.qualityFloor}</span>}
          </div>
        </div>

        <AnimatePresence initial={false}>
          {open &&
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
            className="overflow-hidden border-t border-[var(--border-subtle)]">
            
              <div className="grid gap-3 p-3 lg:grid-cols-2">
                <div>
                  <SectionLabel>Context bundle sent</SectionLabel>
                  <ul className="mt-1.5 space-y-0.5">
                    {(step.contextBundle?.items ?? []).map((item) =>
                  <li key={item.id} className="flex items-baseline gap-2">
                        <span className="min-w-0 flex-1 truncate text-2xs">{item.label}</span>
                        <span className="shrink-0 text-2xs text-tertiary">{item.includedAs}</span>
                        <span className="num shrink-0 text-2xs text-tertiary">
                          {formatTokens(item.tokens)}
                        </span>
                      </li>
                  )}
                  </ul>
                  {step.route &&
                <>
                      <SectionLabel className="mt-3">Router candidates</SectionLabel>
                      <ul className="mt-1.5 space-y-0.5">
                        {step.route.candidates.slice(0, 6).map((candidate) =>
                    <li key={candidate.modelId} className="flex items-baseline gap-2">
                            <span className="min-w-0 flex-1 truncate text-2xs">
                              {getModel(candidate.modelId).displayName}
                            </span>
                            <span
                        className={cn(
                          'shrink-0 truncate text-2xs',
                          candidate.rejected ? 'text-tertiary' : 'text-muted-foreground'
                        )}>
                        
                              {candidate.rejected ?? candidate.note}
                            </span>
                          </li>
                    )}
                      </ul>
                    </>
                }
                </div>
                <div>
                  <SectionLabel>Output</SectionLabel>
                  <pre className="scrollbar-slim mt-1.5 max-h-64 overflow-auto rounded-lg border border-[var(--border-subtle)] bg-base p-2 font-mono text-2xs leading-5 text-muted-foreground">
                    {step.output || '—'}
                  </pre>
                </div>
              </div>
            </motion.div>
          }
        </AnimatePresence>
      </div>
    </li>);

}