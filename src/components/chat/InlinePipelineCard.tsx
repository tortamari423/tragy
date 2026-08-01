import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, DatabaseZap, ExternalLink } from 'lucide-react';
import { cn } from '../../lib/cn';
import { AGENTS } from '../../engine/agents';
import { formatCents, formatLatency, formatTokens } from '../../engine/format';
import { getModel } from '../../engine/modelCatalog';
import { useStudio } from '../../state/store';
import { AgentAvatar, StatusDot } from '../primitives/Bits';
import type { Pipeline } from '../../engine/types';

export function InlinePipelineCard({ pipeline }: {pipeline: Pipeline;}) {
  const setUi = useStudio((s) => s.setUi);
  const [expanded, setExpanded] = useState<string | null>(null);

  const done = pipeline.steps.filter((s) => s.status === 'done').length;

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-raised">
      <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-3 py-2">
        <span className="text-xs font-medium">{pipeline.template}</span>
        <span className="num text-2xs text-tertiary">
          {done}/{pipeline.steps.length} steps
        </span>
        <span className="flex-1" />
        <span className="num text-2xs text-muted-foreground">
          {formatCents(pipeline.totalCostCents)}
        </span>
        <button
          type="button"
          onClick={() => setUi({ activeTab: 'agents' })}
          className="focus-ring flex items-center gap-1 rounded px-1 text-2xs text-muted-foreground hover:text-foreground">
          
          Agent Activity
          <ExternalLink className="size-2.5" aria-hidden />
        </button>
      </div>

      <ul className="divide-y divide-[var(--border-subtle)]">
        {pipeline.steps.map((step) => {
          const def = AGENTS[step.agent];
          const isOpen = expanded === step.id;
          return (
            <li key={step.id}>
              <button
                type="button"
                onClick={() => setExpanded(isOpen ? null : step.id)}
                aria-expanded={isOpen}
                className="focus-ring flex w-full items-center gap-2 px-3 py-1.5 text-left transition-colors duration-120 hover:bg-overlay/60">
                
                <StatusDot status={step.status} />
                <AgentAvatar agent={step.agent} size="sm" accent={def.accent} />
                <span className="text-xs">{def.name}</span>
                {step.pass > 1 && step.pass < 90 &&
                <span className="num rounded bg-warning/15 px-1 text-2xs text-warning">
                    pass {step.pass}
                  </span>
                }
                {step.cacheHit &&
                <span className="flex items-center gap-1 rounded bg-success/15 px-1 text-2xs text-success">
                    <DatabaseZap className="size-2.5" aria-hidden />
                    cache
                  </span>
                }
                <span className="flex-1" />
                {step.modelId &&
                <span className="hidden truncate text-2xs text-tertiary sm:inline">
                    {getModel(step.modelId).displayName}
                  </span>
                }
                <span className="num text-2xs text-muted-foreground">
                  {step.status === 'done' ?
                  `${formatTokens(step.tokensIn + step.tokensOut)} · ${formatCents(step.costCents)}` :
                  step.status === 'running' ?
                  'streaming…' :
                  step.status}
                </span>
                <ChevronDown
                  className={cn(
                    'size-3 shrink-0 text-tertiary transition-transform duration-200',
                    isOpen && 'rotate-180'
                  )}
                  aria-hidden />
                
              </button>

              <AnimatePresence initial={false}>
                {isOpen &&
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
                  className="overflow-hidden">
                  
                    <div className="space-y-2 px-3 pb-3 pt-1">
                      <p className="text-xs text-muted-foreground">{step.headline || def.role}</p>
                      {step.route &&
                    <p className="text-2xs text-tertiary">{step.route.rationale}</p>
                    }
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-2xs text-muted-foreground">
                        <span className="num">
                          context {formatTokens(step.contextBundle?.totalTokens ?? 0)}/
                          {formatTokens(step.contextBundle?.budget ?? 0)}
                        </span>
                        <span className="num">in {formatTokens(step.tokensIn)}</span>
                        <span className="num">out {formatTokens(step.tokensOut)}</span>
                        {step.latencyMs > 0 &&
                      <span className="num">{formatLatency(step.latencyMs)}</span>
                      }
                      </div>
                      {step.output &&
                    <pre className="scrollbar-slim max-h-40 overflow-auto rounded-lg border border-[var(--border-subtle)] bg-base p-2 font-mono text-2xs leading-5 text-muted-foreground">
                          {step.output}
                        </pre>
                    }
                    </div>
                  </motion.div>
                }
              </AnimatePresence>
            </li>);

        })}
      </ul>
    </div>);

}