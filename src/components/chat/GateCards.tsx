import { useState } from 'react';
import { CheckCircle2, CircleSlash, HelpCircle, Wallet } from 'lucide-react';
import { cn } from '../../lib/cn';
import { AGENTS } from '../../engine/agents';
import { formatCents, formatTokens } from '../../engine/format';
import { useStudio } from '../../state/store';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Meter, SectionLabel } from '../primitives/Bits';
import type { ChatMessage, Pipeline } from '../../engine/types';

export function ClarifyCard({ message }: {message: ChatMessage;}) {
  const answerClarify = useStudio((s) => s.answerClarify);
  const running = useStudio((s) => s.ui.running);
  const questions = message.clarify ?? [];
  const [answers, setAnswers] = useState<string[]>(questions.map(() => ''));
  const [submitted, setSubmitted] = useState(false);

  return (
    <div className="rounded-xl border border-[var(--mode-web)]/40 bg-raised">
      <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
        <HelpCircle className="size-3.5 text-mode-web" aria-hidden />
        <span className="text-sm font-medium">Clarify before spending</span>
        <span className="flex-1" />
        <span className="num text-2xs text-tertiary">0 tokens spent on guessing</span>
      </div>
      <div className="space-y-3.5 p-3.5">
        <p className="text-sm text-muted-foreground">{message.content}</p>
        {questions.map((q, index) =>
        <div key={q.question}>
            <p className="text-sm">{q.question}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {q.options.map((option) => {
              const active = answers[index] === option;
              return (
                <button
                  key={option}
                  type="button"
                  disabled={submitted}
                  onClick={() =>
                  setAnswers((prev) => prev.map((a, i) => i === index ? option : a))
                  }
                  className={cn(
                    'focus-ring rounded-full border px-2.5 py-1 text-xs transition-colors duration-120',
                    active ?
                    'border-primary bg-primary/15 text-foreground' :
                    'border-[var(--border-subtle)] text-muted-foreground hover:bg-overlay'
                  )}>
                  
                    {option}
                  </button>);

            })}
            </div>
            <Input
            value={answers[index] ?? ''}
            disabled={submitted}
            onChange={(event) =>
            setAnswers((prev) => prev.map((a, i) => i === index ? event.target.value : a))
            }
            placeholder="Or write your own answer"
            className="mt-2"
            aria-label={q.question} />
          
          </div>
        )}
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            disabled={submitted || running || answers.every((a) => !a.trim())}
            onClick={() => {
              setSubmitted(true);
              void answerClarify(answers);
            }}>
            
            Answer and plan
          </Button>
          {submitted && <span className="text-2xs text-muted-foreground">Planning…</span>}
        </div>
      </div>
    </div>);

}

export function PlanCard({ pipeline }: {pipeline: Pipeline;}) {
  const approvePlan = useStudio((s) => s.approvePlan);
  const cancelRun = useStudio((s) => s.cancelRun);
  const setUi = useStudio((s) => s.setUi);
  const running = useStudio((s) => s.ui.running);
  const plan = pipeline.plan;
  if (!plan) return null;

  const awaiting = pipeline.status === 'awaiting-approval';

  return (
    <div className="rounded-xl border border-[var(--border-strong)] bg-raised">
      <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
        <Wallet className="size-3.5 text-primary" aria-hidden />
        <span className="text-sm font-medium">Plan · approval required</span>
        <span className="flex-1" />
        <span className="num text-2xs text-muted-foreground">
          {formatCents(plan.estimateCents)} · {formatTokens(plan.estimateTokens)} tokens
        </span>
      </div>

      <div className="space-y-3.5 p-3.5">
        <p className="text-sm text-muted-foreground">{plan.summary}</p>

        <div>
          <SectionLabel>Routes</SectionLabel>
          <ul className="mt-1.5 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-lg border border-[var(--border-subtle)]">
            {plan.pages.map((page) =>
            <li key={page.route} className="px-2.5 py-2">
                <div className="flex items-baseline gap-2">
                  <code className="font-mono text-xs text-primary">{page.route}</code>
                  <span className="text-xs">{page.name}</span>
                </div>
                <p className="mt-0.5 text-2xs text-muted-foreground">{page.purpose}</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {page.components.map((c) =>
                <span
                  key={c}
                  className="rounded border border-[var(--border-subtle)] px-1.5 text-2xs text-tertiary">
                  
                      {c}
                    </span>
                )}
                </div>
              </li>
            )}
          </ul>
        </div>

        <div>
          <SectionLabel>Work breakdown</SectionLabel>
          <ul className="mt-1.5 space-y-1.5">
            {plan.workBreakdown.map((row) =>
            <li key={row.agent}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-xs">{AGENTS[row.agent].name}</span>
                  <span className="num shrink-0 text-2xs text-muted-foreground">
                    {formatCents(row.estimateCents)}
                  </span>
                </div>
                <p className="text-2xs text-tertiary">{row.work}</p>
                <Meter value={row.estimateCents} max={plan.estimateCents} className="mt-1" />
              </li>
            )}
          </ul>
        </div>

        {awaiting ?
        <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={running} onClick={() => void approvePlan()}>
              <CheckCircle2 className="size-3.5" aria-hidden />
              Approve and execute
            </Button>
            <Button size="sm" variant="outline" onClick={() => setUi({ inspectorSection: 'pipeline' })}>
              Adjust models
            </Button>
            <Button size="sm" variant="ghost" onClick={cancelRun}>
              <CircleSlash className="size-3.5" aria-hidden />
              Cancel
            </Button>
          </div> :

        <p className="text-2xs text-tertiary">
            {pipeline.status === 'cancelled' ? 'Cancelled before execution.' : 'Approved.'}
          </p>
        }
      </div>
    </div>);

}

export function QualityCard({ pipeline }: {pipeline: Pipeline;}) {
  const report = pipeline.quality;
  if (!report) return null;
  return (
    <div
      className={cn(
        'rounded-xl border bg-raised',
        report.passed ? 'border-[var(--success)]/40' : 'border-[var(--warning)]/40'
      )}>
      
      <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
        <span
          className={cn('size-1.5 rounded-full', report.passed ? 'bg-success' : 'bg-warning')}
          aria-hidden />
        
        <span className="text-sm font-medium">
          Quality review · pass {report.pass} {report.passed ? '· passing' : '· fixes required'}
        </span>
      </div>
      <ul className="divide-y divide-[var(--border-subtle)]">
        {report.dimensions.map((dim) => {
          const ok = dim.score >= dim.threshold;
          return (
            <li key={dim.name} className="px-3.5 py-2">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-xs">{dim.name}</span>
                <span className={cn('num text-2xs', ok ? 'text-success' : 'text-warning')}>
                  {dim.score}/5 · need {dim.threshold}
                </span>
              </div>
              <p className="mt-0.5 text-2xs text-muted-foreground">{dim.note}</p>
              <Meter
                value={dim.score}
                max={5}
                tone={ok ? 'success' : 'warning'}
                className="mt-1.5" />
              
            </li>);

        })}
      </ul>
    </div>);

}