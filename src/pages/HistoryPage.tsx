import { useNavigate } from 'react-router-dom';
import { History } from 'lucide-react';
import { formatCents, formatTokens, relativeTime } from '../engine/format';
import { requestsPerTaskSeries } from '../state/selectors';
import { useActiveProject, useStudio } from '../state/store';
import { EmptyState } from '../components/primitives/EmptyState';
import { ModeBadge, SectionLabel } from '../components/primitives/Bits';
import { Button } from '../components/ui/Button';

export function HistoryPage() {
  const project = useActiveProject();
  const tasks = useStudio((s) => s.tasks);
  const decisions = useStudio((s) => s.decisions);
  const usage = useStudio((s) => s.usage);
  const setUi = useStudio((s) => s.setUi);
  const navigate = useNavigate();

  const scoped = tasks.
  filter((t) => t.projectId === project.id).
  slice().
  sort((a, b) => b.createdAt - a.createdAt);
  const series = requestsPerTaskSeries(scoped, usage);
  const avgRequests = series.length ? series.reduce((s, t) => s + t.requests, 0) / series.length : 0;
  const requestsByTask = new Map(series.map((s) => [s.title, s.requests]));

  if (scoped.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <EmptyState
          icon={History}
          title="No task history"
          description="Completed tasks, their cost and the decisions agents recorded all land here."
          action={
          <Button size="sm" variant="outline" onClick={() => navigate('/')}>
              Start a task
            </Button>
          } />
        
      </div>);

  }

  return (
    <div className="scrollbar-slim flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1080px] px-6 py-6">
        <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">History</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {scoped.length} tasks · average {avgRequests.toFixed(1)} free-tier requests per
              completed task · {formatCents(0)} spent
            </p>
          </div>
        </header>

        <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-raised">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-[var(--border-subtle)]">
                {['Task', 'Mode', 'Tokens', 'Requests', 'Cost', 'When', ''].map((head) =>
                <th
                  key={head}
                  scope="col"
                  className="px-3 py-2 text-2xs font-medium uppercase tracking-[0.08em] text-tertiary">
                  
                    {head}
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {scoped.map((task) =>
              <tr key={task.id} className="border-b border-[var(--border-subtle)] last:border-0 hover:bg-overlay/50">
                  <td className="max-w-[380px] px-3 py-2">
                    <p className="truncate text-xs">{task.title}</p>
                    <p className="truncate text-2xs text-tertiary">{task.prompt}</p>
                  </td>
                  <td className="px-3 py-2">
                    <ModeBadge mode={task.mode} />
                  </td>
                  <td className="num px-3 py-2 text-2xs text-muted-foreground">
                    {formatTokens(task.tokensIn + task.tokensOut)}
                  </td>
                  <td className="num px-3 py-2 text-xs">{requestsByTask.get(task.title) ?? '—'}</td>
                  <td className="num px-3 py-2 text-xs text-muted-foreground">{formatCents(0)}</td>
                  <td className="px-3 py-2 text-2xs text-tertiary">{relativeTime(task.createdAt)}</td>
                  <td className="px-3 py-2 text-right">
                    <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      setUi({ activeTaskId: task.id, activeTab: 'chat' });
                      navigate('/');
                    }}>
                    
                      Open
                    </Button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-5">
          <SectionLabel>Decision log</SectionLabel>
          <ul className="mt-2 space-y-2">
            {decisions.
            filter((d) => d.projectId === project.id).
            map((decision) =>
            <li
              key={decision.id}
              className="rounded-xl border border-[var(--border-subtle)] bg-raised px-3 py-2.5">
              
                  <div className="flex flex-wrap items-baseline gap-2">
                    <p className="text-sm font-medium">{decision.title}</p>
                    <span className="rounded border border-[var(--border-subtle)] px-1.5 text-2xs text-tertiary">
                      {decision.agent}
                    </span>
                    <span className="text-2xs text-tertiary">{relativeTime(decision.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{decision.rationale}</p>
                  <p className="mt-1 text-2xs text-tertiary">
                    Alternatives considered: {decision.alternatives.join(' · ')}
                  </p>
                </li>
            )}
          </ul>
        </div>
      </div>
    </div>);

}