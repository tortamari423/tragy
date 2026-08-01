import { useMemo } from 'react';
import { AlertTriangle, Files, Pin, PinOff, Ban } from 'lucide-react';
import { cn } from '../../lib/cn';
import { AGENTS } from '../../engine/agents';
import { formatTokens } from '../../engine/format';
import { useActivePipeline, useStudio } from '../../state/store';
import { Meter, SectionLabel } from '../primitives/Bits';
import { EmptyState } from '../primitives/EmptyState';
import type { AgentId, ContextReason, Mode } from '../../engine/types';

const PRIMARY_AGENT: Record<Mode, AgentId> = {
  text: 'promptIntelligence',
  component: 'component',
  web: 'design'
};

const REASON_LABEL: Record<ContextReason, string> = {
  always: 'always included',
  keyword: 'keyword match',
  vector: 'vector neighbour',
  graph: '1-hop dependency',
  registry: 'registry match',
  pinned: 'pinned',
  memory: 'memory policy'
};

const REASON_TONE: Record<ContextReason, string> = {
  always: 'text-primary',
  keyword: 'text-chart-2',
  vector: 'text-chart-5',
  graph: 'text-chart-3',
  registry: 'text-mode-component',
  pinned: 'text-warning',
  memory: 'text-muted-foreground'
};

export function ContextPanel() {
  const ui = useStudio((s) => s.ui);
  const previewBundle = useStudio((s) => s.previewBundle);
  const togglePin = useStudio((s) => s.togglePin);
  const toggleExclude = useStudio((s) => s.toggleExclude);
  const pipeline = useActivePipeline();

  const lastStep = [...(pipeline?.steps ?? [])].
  reverse().
  find((s) => s.contextBundle && s.status === 'done');

  const mode = ui.composerMode ?? pipeline?.mode ?? null;
  const bundle = useMemo(() => {
    if (lastStep?.contextBundle) return lastStep.contextBundle;
    if (!mode) return null;
    return previewBundle(PRIMARY_AGENT[mode], 'preview');
  }, [lastStep, mode, previewBundle]);

  if (!bundle) {
    return (
      <EmptyState
        compact
        icon={Files}
        title="No context yet"
        description="Select a mode to see the exact bundle that would be sent, before anything runs." />);


  }

  const ratio = bundle.totalTokens / bundle.budget;

  return (
    <div className="space-y-3">
      <div>
        <div className="flex items-baseline justify-between">
          <span className="text-xs">
            {AGENTS[bundle.agent].name}
            {lastStep ? ' · last run' : ' · dry run'}
          </span>
          <span className="num text-2xs text-muted-foreground">
            {formatTokens(bundle.totalTokens)} / {formatTokens(bundle.budget)}
          </span>
        </div>
        <Meter
          value={bundle.totalTokens}
          max={bundle.budget}
          tone={ratio > 0.95 ? 'warning' : 'primary'}
          className="mt-1.5" />
        
        <p className="mt-1.5 text-2xs text-tertiary">
          {bundle.items.length} items · never the whole repository. Pin to force inclusion, exclude to
          drop from the next run.
        </p>
      </div>

      <ul className="space-y-1">
        {bundle.items.map((item) => {
          const pinned = ui.pinned.includes(item.id);
          const excluded = ui.excluded.includes(item.id);
          return (
            <li
              key={item.id}
              className={cn(
                'group rounded-lg border border-[var(--border-subtle)] bg-raised px-2.5 py-1.5',
                excluded && 'opacity-50'
              )}>
              
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-xs">{item.label}</span>
                <span className="num shrink-0 text-2xs text-tertiary">{formatTokens(item.tokens)}</span>
              </div>
              {item.path &&
              <p className="truncate font-mono text-2xs text-tertiary">{item.path}</p>
              }
              <div className="mt-1 flex items-center gap-1.5">
                <span className={cn('text-2xs', REASON_TONE[item.reason])}>
                  {REASON_LABEL[item.reason]}
                </span>
                <span className="text-2xs text-tertiary">·</span>
                <span className="truncate text-2xs text-tertiary">{item.reasonDetail}</span>
                <span className="flex-1" />
                <span className="shrink-0 rounded border border-[var(--border-subtle)] px-1 text-2xs text-tertiary">
                  {item.includedAs}
                </span>
                <button
                  type="button"
                  onClick={() => togglePin(item.id)}
                  aria-label={pinned ? `Unpin ${item.label}` : `Pin ${item.label}`}
                  className={cn(
                    'focus-ring rounded p-0.5 text-tertiary opacity-0 transition-opacity duration-120 hover:text-foreground group-hover:opacity-100',
                    pinned && 'text-warning opacity-100'
                  )}>
                  
                  {pinned ? <PinOff className="size-3" aria-hidden /> : <Pin className="size-3" aria-hidden />}
                </button>
                <button
                  type="button"
                  onClick={() => toggleExclude(item.id)}
                  aria-label={excluded ? `Include ${item.label}` : `Exclude ${item.label}`}
                  className={cn(
                    'focus-ring rounded p-0.5 text-tertiary opacity-0 transition-opacity duration-120 hover:text-danger group-hover:opacity-100',
                    excluded && 'text-danger opacity-100'
                  )}>
                  
                  <Ban className="size-3" aria-hidden />
                </button>
              </div>
            </li>);

        })}
      </ul>

      {bundle.dropped.length > 0 &&
      <div className="rounded-lg border border-[var(--warning)]/35 bg-warning/5 px-2.5 py-2">
          <SectionLabel className="text-warning">Dropped · logged, never silent</SectionLabel>
          <ul className="mt-1 space-y-0.5">
            {bundle.dropped.slice(0, 6).map((item, index) =>
          <li key={`${item.label}-${index}`} className="flex items-baseline gap-1.5">
                <AlertTriangle className="mt-[3px] size-2.5 shrink-0 text-warning" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-2xs text-muted-foreground">
                  {item.label}
                </span>
                <span className="num shrink-0 text-2xs text-tertiary">{item.reason}</span>
              </li>
          )}
          </ul>
          {bundle.dropped.length > 6 &&
        <p className="mt-1 text-2xs text-tertiary">+{bundle.dropped.length - 6} more</p>
        }
        </div>
      }
    </div>);

}