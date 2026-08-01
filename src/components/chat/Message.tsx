import { Check, Copy, DatabaseZap, GitBranch, Info, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { cn } from '../../lib/cn';
import { AGENTS } from '../../engine/agents';
import { clockTime, formatCents, formatTokens } from '../../engine/format';
import { getModel } from '../../engine/modelCatalog';
import { useStudio } from '../../state/store';
import { AgentAvatar } from '../primitives/Bits';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/Tooltip';
import { InlinePipelineCard } from './InlinePipelineCard';
import { ClarifyCard, PlanCard, QualityCard } from './GateCards';
import { Markdown } from './Markdown';
import type { ChatMessage } from '../../engine/types';

interface MessageProps {
  message: ChatMessage;
  onReuse: (prompt: string) => void;
}

export function MessageRow({ message, onReuse }: MessageProps) {
  const pipelines = useStudio((s) => s.pipelines);
  const setUi = useStudio((s) => s.setUi);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setUi({ notice: 'Clipboard unavailable in this context' });
    }
  };

  if (message.role === 'user') {
    return (
      <div className="group flex justify-end">
        <div className="max-w-[76%]">
          <div className="rounded-xl rounded-br-sm border border-[var(--border-subtle)] bg-overlay px-3 py-2 text-base">
            <p className="whitespace-pre-wrap">{message.content}</p>
          </div>
          <div className="mt-1 flex items-center justify-end gap-2 text-2xs text-tertiary opacity-0 transition-opacity duration-120 group-hover:opacity-100">
            <span className="num">{formatTokens(message.tokensIn)} tok</span>
            <button
              type="button"
              onClick={() => onReuse(message.content)}
              className="focus-ring flex items-center gap-1 rounded px-1 hover:text-foreground">
              
              <RefreshCw className="size-2.5" aria-hidden />
              Reuse
            </button>
            <button
              type="button"
              onClick={copy}
              className="focus-ring flex items-center gap-1 rounded px-1 hover:text-foreground">
              
              {copied ? <Check className="size-2.5" aria-hidden /> : <Copy className="size-2.5" aria-hidden />}
              Copy
            </button>
            <span>{clockTime(message.createdAt)}</span>
          </div>
        </div>
      </div>);

  }

  if (message.role === 'system') {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-[var(--warning)]/35 bg-warning/5 px-3 py-2">
        <Info className="size-3.5 shrink-0 text-warning" aria-hidden />
        <p className="text-xs text-muted-foreground">{message.content}</p>
      </div>);

  }

  const pipeline = pipelines.find((p) => p.id === message.pipelineId);

  if (message.kind === 'pipeline') {
    return pipeline ? <InlinePipelineCard pipeline={pipeline} /> : null;
  }
  if (message.kind === 'clarify') {
    return <ClarifyCard message={message} />;
  }
  if (message.kind === 'plan') {
    return pipeline ? <PlanCard pipeline={pipeline} /> : null;
  }
  if (message.kind === 'quality') {
    return (
      <div className="space-y-2">
        {pipeline && <QualityCard pipeline={pipeline} />}
        <p className="text-sm text-muted-foreground">{message.content}</p>
      </div>);

  }

  const def = message.agent ? AGENTS[message.agent] : undefined;
  const model = message.modelId ? getModel(message.modelId) : undefined;

  return (
    <article className="group">
      <header className="mb-1.5 flex items-center gap-2">
        {message.agent && def && <AgentAvatar agent={message.agent} accent={def.accent} />}
        <span className="text-xs font-medium">{def?.name ?? 'Agent'}</span>
        {model &&
        <span className="rounded border border-[var(--border-subtle)] px-1.5 text-2xs text-muted-foreground">
            {model.displayName}
          </span>
        }
        {message.cacheHit &&
        <span className="flex items-center gap-1 rounded bg-success/15 px-1.5 text-2xs text-success">
            <DatabaseZap className="size-2.5" aria-hidden />
            cache {message.cacheHit}
          </span>
        }
        {message.rationale &&
        <Tooltip>
            <TooltipTrigger asChild>
              <button
              type="button"
              className="focus-ring rounded p-0.5 text-tertiary hover:text-foreground"
              aria-label="Why this model">
              
                <Info className="size-3" aria-hidden />
              </button>
            </TooltipTrigger>
            <TooltipContent className="max-w-[320px]">{message.rationale}</TooltipContent>
          </Tooltip>
        }
      </header>

      <div className="pl-8">
        <Markdown content={message.content} />
        {message.streaming &&
        <span
          className="ml-0.5 inline-block h-4 w-[2px] translate-y-[2px] rounded-full bg-primary"
          style={{ animation: 'shimmer-caret 1s ease-in-out infinite' }}
          aria-hidden />

        }

        <div className="mt-2 flex items-center gap-2.5 text-2xs text-tertiary">
          <span className="num">
            {formatTokens(message.tokensIn)} in · {formatTokens(message.tokensOut)} out
          </span>
          <span className="num">{message.costCents > 0 ? formatCents(message.costCents) : '$0.00'}</span>
          <span className="flex items-center gap-2 opacity-0 transition-opacity duration-120 group-hover:opacity-100">
            <button
              type="button"
              onClick={copy}
              className="focus-ring flex items-center gap-1 rounded px-1 hover:text-foreground">
              
              {copied ? <Check className="size-2.5" aria-hidden /> : <Copy className="size-2.5" aria-hidden />}
              Copy
            </button>
            <button
              type="button"
              onClick={() => setUi({ activeTab: 'agents' })}
              className="focus-ring flex items-center gap-1 rounded px-1 hover:text-foreground">
              
              <GitBranch className="size-2.5" aria-hidden />
              Inspect run
            </button>
          </span>
        </div>
      </div>
    </article>);

}