import { AnimatePresence, motion } from 'framer-motion';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis } from
'recharts';
import { KeyRound, ShieldAlert, TrendingDown, X } from 'lucide-react';
import { AGENTS } from '../../engine/agents';
import { CLASS_META } from '../../engine/modelClasses';
import { formatCents, formatTokens } from '../../engine/format';
import { formatResetIn } from '../../engine/quota';
import { dailySeries, fastClassRatio, requestsPerTaskSeries } from '../../state/selectors';
import { useStudio } from '../../state/store';
import { useQuota } from '../../state/useQuota';
import { Meter, SectionLabel } from '../primitives/Bits';

const axisStyle = { fontSize: 10, fill: 'var(--text-tertiary)' } as const;

/**
 * The QUOTA drawer. On a free-tier-only V1 the scarce resource is requests per
 * minute and per day, so requests are the primary metric. Cost is still shown
 * — truthfully, as $0.00 / FREE — rather than hidden.
 */
export function QuotaDrawer() {
  const open = useStudio((s) => s.ui.costDrawerOpen);
  const setUi = useStudio((s) => s.setUi);
  const usage = useStudio((s) => s.usage);
  const tasks = useStudio((s) => s.tasks);
  const cacheStats = useStudio((s) => s.cacheStats);
  const snapshot = useQuota();

  const daily = dailySeries(usage);
  const perTask = requestsPerTaskSeries(tasks, usage);
  const trend = perTask.length > 1 ? perTask[perTask.length - 1].requests - perTask[0].requests : 0;
  const fastRatio = fastClassRatio(usage);

  const requestsByAgent = new Map<string, number>();
  for (const u of usage) requestsByAgent.set(u.agent, (requestsByAgent.get(u.agent) ?? 0) + 1);
  const agentRows = [...requestsByAgent.entries()].
  map(([agent, requests]) => ({ agent, requests })).
  sort((a, b) => b.requests - a.requests);
  const maxAgent = agentRows[0]?.requests ?? 1;

  const totalToday = snapshot.requestsUsedToday + snapshot.requestsRemainingToday;
  const usedRatio = totalToday ? snapshot.requestsUsedToday / totalToday : 0;

  return (
    <AnimatePresence>
      {open &&
      <div className="fixed inset-0 z-40 flex justify-end">
          <motion.div
          className="absolute inset-0 bg-[oklch(0_0_0/0.45)]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onClick={() => setUi({ costDrawerOpen: false })} />
        
          <motion.aside
          role="dialog"
          aria-label="Quota analytics"
          initial={{ x: 32, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 24, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 380, damping: 32 }}
          className="glass relative z-10 flex h-full w-full max-w-[480px] flex-col border-l border-[var(--border-strong)]">
          
            <header className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
              <div>
                <h2 className="text-md font-semibold tracking-tight">Quota</h2>
                <p className="text-xs text-muted-foreground">
                  Free tier — requests are the budget. Spend to date: {formatCents(0)}.
                </p>
              </div>
              <button
              type="button"
              onClick={() => setUi({ costDrawerOpen: false })}
              aria-label="Close quota drawer"
              className="focus-ring rounded-md p-1 text-muted-foreground hover:bg-overlay hover:text-foreground">
              
                <X className="size-4" aria-hidden />
              </button>
            </header>

            <div className="scrollbar-slim flex-1 overflow-y-auto p-4">
              <div className="grid grid-cols-2 gap-2">
                {[
              { label: 'Requests today', value: `${snapshot.requestsUsedToday}` },
              { label: 'Remaining', value: `${snapshot.requestsRemainingToday}` },
              { label: 'Resets in', value: formatResetIn(snapshot.resetAt) },
              {
                label: 'Projected exhaustion',
                value: snapshot.projectedExhaustionAt ?
                formatResetIn(snapshot.projectedExhaustionAt) :
                'not today'
              }].
              map((stat) =>
              <div
                key={stat.label}
                className="rounded-lg border border-[var(--border-subtle)] bg-raised px-3 py-2">
                
                    <p className="text-2xs uppercase tracking-[0.08em] text-tertiary">{stat.label}</p>
                    <p className="num mt-0.5 text-md font-semibold">{stat.value}</p>
                  </div>
              )}
              </div>

              <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-raised p-3">
                <div className="flex items-baseline justify-between">
                  <SectionLabel>Daily request budget</SectionLabel>
                  <span className="num text-2xs text-muted-foreground">
                    {snapshot.requestsUsedToday} / {totalToday}
                  </span>
                </div>
                <Meter
                value={snapshot.requestsUsedToday}
                max={Math.max(1, totalToday)}
                tone={usedRatio > 0.9 ? 'danger' : usedRatio > 0.7 ? 'warning' : 'primary'}
                className="mt-2" />
              
                <p className="mt-2 text-2xs text-muted-foreground">
                  {snapshot.requestsSavedByCache} requests never sent thanks to the cache ·{' '}
                  {formatTokens(cacheStats.tokensSaved)} tokens saved · monetary spend{' '}
                  <span className="num">{formatCents(0)}</span> (FREE)
                </p>
              </div>

              <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-raised p-3">
                <SectionLabel>Per model · free-tier headroom</SectionLabel>
                <ul className="mt-2 space-y-2">
                  {snapshot.models.map((m) =>
                <li key={m.modelId}>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-xs">
                          {m.displayName}{' '}
                          <span className="text-2xs text-tertiary">{CLASS_META[m.modelClass].token}</span>
                        </span>
                        <span className="num shrink-0 text-2xs text-muted-foreground">
                          {m.rpdUsed}/{m.rpdLimit} today · {m.rpmUsed}/{m.rpmLimit} rpm
                        </span>
                      </div>
                      <Meter
                    value={m.rpdUsed}
                    max={Math.max(1, m.rpdLimit)}
                    tone={m.headroom < 0.1 ? 'danger' : m.headroom < 0.3 ? 'warning' : 'primary'}
                    className="mt-1" />
                  
                    </li>
                )}
                </ul>
              </div>

              <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-raised p-3">
                <div className="flex items-center justify-between">
                  <SectionLabel>Requests per completed task</SectionLabel>
                  <span className="flex items-center gap-1 text-2xs text-success">
                    <TrendingDown className="size-3" aria-hidden />
                    {trend <= 0 ? 'trending down' : 'trending up'}
                  </span>
                </div>
                <div className="mt-2 h-28">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={perTask} margin={{ top: 4, right: 4, bottom: 0, left: -26 }}>
                      <CartesianGrid stroke="var(--border-subtle)" vertical={false} />
                      <XAxis dataKey="label" tick={axisStyle} tickLine={false} axisLine={false} />
                      <YAxis tick={axisStyle} tickLine={false} axisLine={false} width={34} allowDecimals={false} />
                      <RTooltip
                      contentStyle={{
                        background: 'var(--bg-overlay)',
                        border: '1px solid var(--border-strong)',
                        borderRadius: 8,
                        fontSize: 11
                      }}
                      formatter={(value: number, _n, item) => [
                      `${value} requests`,
                      item?.payload?.title ?? 'task']
                      } />
                    
                      <Line
                      type="monotone"
                      dataKey="requests"
                      stroke="var(--chart-1)"
                      strokeWidth={2}
                      dot={{ r: 2, fill: 'var(--chart-1)' }} />
                    
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-raised p-3">
                <div className="flex items-center justify-between">
                  <SectionLabel>Requests per day</SectionLabel>
                  <span className="num text-2xs text-muted-foreground">
                    {Math.round(fastRatio * 100)}% served by class:fast
                  </span>
                </div>
                <div className="mt-2 h-32">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={daily} margin={{ top: 4, right: 0, bottom: 0, left: -26 }}>
                      <CartesianGrid stroke="var(--border-subtle)" vertical={false} />
                      <XAxis dataKey="day" tick={axisStyle} tickLine={false} axisLine={false} interval={4} />
                      <YAxis tick={axisStyle} tickLine={false} axisLine={false} width={34} allowDecimals={false} />
                      <RTooltip
                      contentStyle={{
                        background: 'var(--bg-overlay)',
                        border: '1px solid var(--border-strong)',
                        borderRadius: 8,
                        fontSize: 11
                      }}
                      formatter={(value: number, name) => [`${value} requests`, name]} />
                    
                      <Bar dataKey="fastRequests" stackId="a" fill="var(--chart-2)" />
                      <Bar dataKey="requests" stackId="b" fill="var(--chart-1)" radius={[2, 2, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-[var(--border-subtle)] bg-raised p-3">
                  <SectionLabel>Requests by agent</SectionLabel>
                  <ul className="mt-2 space-y-2">
                    {agentRows.map((row) =>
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

                <div className="rounded-lg border border-[var(--border-subtle)] bg-raised p-3">
                  <SectionLabel>Key pool</SectionLabel>
                  <ul className="mt-2 space-y-2">
                    {snapshot.keys.map((k) =>
                  <li key={k.id} className="flex items-center gap-2">
                        <KeyRound className="size-3 shrink-0 text-tertiary" aria-hidden />
                        <span className="truncate text-xs">
                          {k.label} <span className="text-tertiary">····{k.last4}</span>
                        </span>
                        <span className="num ml-auto shrink-0 text-2xs text-muted-foreground">
                          {k.cooldownUntil > Date.now() ?
                      `cooling ${formatResetIn(k.cooldownUntil)}` :
                      `${k.rpdUsed}/${k.rpdLimit}`}
                        </span>
                      </li>
                  )}
                  </ul>
                  <p className="mt-3 text-2xs text-muted-foreground">
                    Requests round-robin across enabled keys. An exhausted key cools down
                    automatically instead of being retried.
                  </p>
                </div>
              </div>

              <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-raised p-3">
                <div className="flex items-center gap-1.5">
                  <ShieldAlert className="size-3.5 text-warning" aria-hidden />
                  <SectionLabel>Degradation policy on exhaustion</SectionLabel>
                </div>
                <ol className="mt-2 space-y-1 text-2xs text-muted-foreground">
                  <li>1 · Serve from cache — content hash, then semantic near-miss.</li>
                  <li>2 · Downgrade the requested class to class:fast.</li>
                  <li>3 · Queue until the reset window, with the wait shown to you.</li>
                  <li>
                    4 · Fail with the reset timestamp and an action. Never a generic error, and the
                    model that actually served each call is always recorded.
                  </li>
                </ol>
              </div>
            </div>
          </motion.aside>
        </div>
      }
    </AnimatePresence>);

}