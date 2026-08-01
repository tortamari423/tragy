import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis } from
'recharts';
import { AlertTriangle, Ban, Play } from 'lucide-react';
import { LabPage } from '../../components/lab/LabShell';
import { MetricTile, ModelChip, QuotaRow, SampleGate } from '../../components/lab/LabBits';
import { Panel } from '../../components/primitives/Panel';
import { SectionLabel, StatRow } from '../../components/primitives/Bits';
import { Button } from '../../components/ui/Button';
import { AGENTS } from '../../engine/agents';
import { formatCents, formatLatency, formatTokens } from '../../engine/format';
import { ERROR_CLASS_LABEL, LAB_PROVIDERS, allQuotas } from '../../engine/lab/providers';
import { acceptanceRate, costPerAccepted } from '../../engine/lab/routerLab';
import { formatPct, percentile, wilson } from '../../engine/lab/stats';
import type { ErrorClass } from '../../engine/lab/types';
import { LAB_NOW, useLab } from '../../state/labStore';

const DAY = 86_400_000;

export function LabObservePage() {
  const traces = useLab((s) => s.traces);
  const canaries = useLab((s) => s.canaries);
  const setCanaryStatus = useLab((s) => s.setCanaryStatus);

  const quotas = useMemo(() => allQuotas(LAB_NOW), []);

  const daily = useMemo(() => {
    const days = 14;
    return Array.from({ length: days }, (_, i) => {
      const dayStart = LAB_NOW - (days - 1 - i) * DAY;
      const own = traces.filter((t) => t.ts >= dayStart - DAY / 2 && t.ts < dayStart + DAY / 2);
      const cost = own.reduce((s, t) => s + t.costCents, 0);
      const saved = own.filter((t) => t.cacheHit).length * 0.9;
      return {
        day: new Date(dayStart).toLocaleDateString([], { month: 'short', day: 'numeric' }),
        cost: Number((cost / 100).toFixed(4)),
        saved: Number((saved / 100).toFixed(4)),
        tokens: own.reduce((s, t) => s + t.tokensIn + t.tokensOut, 0),
        accepted: own.length ? own.filter((t) => t.verdict === 'accepted').length / own.length : 0
      };
    });
  }, [traces]);

  const byAgent = useMemo(
    () =>
    Object.values(AGENTS).
    map((agent) => {
      const own = traces.filter((t) => t.agentId === agent.id);
      const accepted = own.filter((t) => t.verdict === 'accepted').length;
      return {
        agentId: agent.id,
        name: agent.name,
        n: own.length,
        interval: wilson(accepted, own.length),
        escalation: own.length ? own.filter((t) => t.escalatedFromModelId).length / own.length : 0,
        cost: own.reduce((s, t) => s + t.costCents, 0)
      };
    }).
    filter((a) => a.n > 0).
    sort((a, b) => b.n - a.n),
    [traces]
  );

  const errors = useMemo(() => {
    const map = new Map<ErrorClass, number>();
    for (const t of traces) {
      if (!t.errorClass) continue;
      map.set(t.errorClass, (map.get(t.errorClass) ?? 0) + 1);
    }
    return [...map.entries()].map(([id, count]) => ({ id, label: ERROR_CLASS_LABEL[id], count }));
  }, [traces]);

  const cacheHits = traces.filter((t) => t.cacheHit).length;
  const dollarsSaved = cacheHits * 0.9;
  const p95 = percentile(traces.map((t) => t.latencyMs), 95);
  const totalCost = traces.reduce((s, t) => s + t.costCents, 0);

  return (
    <LabPage
      title="Production observability"
      description="Implicit signal from real Studio usage — accept, edit, reject, revert. These are the only metrics that actually matter; offline scores are proxies for them."
      maxWidth={1320}>
      
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <MetricTile label="Spend (14d)" value={formatCents(totalCost)} hint={`${traces.length} traces`} />
        <MetricTile
          label="Cost / accepted"
          value={formatCents(costPerAccepted(traces), { precise: true })}
          hint="the routing north star" />
        
        <MetricTile
          label="Acceptance"
          value={formatPct(acceptanceRate(traces), 1)}
          tone="success"
          hint="accepted without edits" />
        
        <MetricTile
          label="Cache saved"
          value={formatCents(dollarsSaved)}
          tone="success"
          hint={`${formatPct(cacheHits / (traces.length || 1), 0)} hit rate`} />
        
        <MetricTile label="p95 latency" value={formatLatency(p95)} hint="all agents, all models" />
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-3">
          <Panel title="Cost and cache savings over time" description="Daily spend against what the cache absorbed.">
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={daily} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
                  <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="2 4" vertical={false} />
                  <XAxis dataKey="day" tick={{ fontSize: 10, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} />
                  <RTooltip
                    contentStyle={{
                      background: 'var(--bg-overlay)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 8,
                      fontSize: 11
                    }} />
                  
                  <Area
                    type="monotone"
                    dataKey="cost"
                    name="Spend $"
                    stroke="var(--chart-1)"
                    fill="var(--chart-1)"
                    fillOpacity={0.16}
                    strokeWidth={1.4} />
                  
                  <Area
                    type="monotone"
                    dataKey="saved"
                    name="Saved by cache $"
                    stroke="var(--success)"
                    fill="var(--success)"
                    fillOpacity={0.12}
                    strokeWidth={1.4} />
                  
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <div className="grid gap-3 md:grid-cols-2">
            <Panel title="Acceptance rate trend" description="Daily share of artifacts accepted with no edit.">
              <div className="h-[180px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={daily} margin={{ top: 8, right: 8, bottom: 0, left: -22 }}>
                    <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="2 4" vertical={false} />
                    <XAxis dataKey="day" tick={{ fontSize: 9, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} />
                    <YAxis
                      domain={[0, 1]}
                      tickFormatter={(v: number) => `${Math.round(v * 100)}%`}
                      tick={{ fontSize: 9, fill: 'var(--text-tertiary)' }}
                      axisLine={false}
                      tickLine={false} />
                    
                    <RTooltip
                      formatter={(v: number) => `${(v * 100).toFixed(1)}%`}
                      contentStyle={{
                        background: 'var(--bg-overlay)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: 8,
                        fontSize: 11
                      }} />
                    
                    <Line type="monotone" dataKey="accepted" stroke="var(--primary)" strokeWidth={1.6} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="Error taxonomy" description="Every failure is classified so the limiter can respond correctly.">
              {errors.length === 0 ?
              <p className="text-xs text-muted-foreground">No errors recorded in the window.</p> :

              <div className="h-[180px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={errors} layout="vertical" margin={{ top: 4, right: 12, bottom: 0, left: 40 }}>
                      <XAxis type="number" hide />
                      <YAxis
                      type="category"
                      dataKey="label"
                      width={100}
                      tick={{ fontSize: 9, fill: 'var(--text-tertiary)' }}
                      axisLine={false}
                      tickLine={false} />
                    
                      <Bar dataKey="count" radius={[0, 3, 3, 0]}>
                        {errors.map((e) =>
                      <Cell
                        key={e.id}
                        fill={
                        e.id === 'quota_exhausted' || e.id === 'rate_limit' ?
                        'var(--warning)' :
                        'var(--danger)'
                        } />

                      )}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              }
            </Panel>
          </div>

          <Panel title="Acceptance by agent" description="Every rate carries its Wilson interval and sample size." bodyClassName="p-0">
            <ul className="divide-y divide-[var(--border-subtle)]">
              {byAgent.map((a) =>
              <li key={a.agentId} className="px-3.5 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium">{a.name}</span>
                    <span className="num text-2xs tabular-nums text-muted-foreground">
                      {formatPct(a.interval.mean, 1)} ({formatPct(a.interval.lo, 1)}–{formatPct(a.interval.hi, 1)}) · n=
                      {a.n} · esc {formatPct(a.escalation, 1)} · {formatCents(a.cost)}
                    </span>
                  </div>
                  <div className="relative mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
                    <div
                    className="absolute inset-y-0 rounded-full bg-[var(--border-strong)]"
                    style={{
                      left: `${a.interval.lo * 100}%`,
                      width: `${Math.max(1, (a.interval.hi - a.interval.lo) * 100)}%`
                    }} />
                  
                    <div
                    className="absolute inset-y-0 w-[2px] rounded-full bg-primary"
                    style={{ left: `${a.interval.mean * 100}%` }} />
                  
                  </div>
                </li>
              )}
            </ul>
          </Panel>
        </div>

        <div className="space-y-3">
          <Panel title="Free quota consumption" description="Shadow traffic is skipped when a provider is close to its cap.">
            <div className="divide-y divide-[var(--border-subtle)]">
              {quotas.
              filter((q) => {
                const provider = LAB_PROVIDERS.find((p) => p.id === q.providerId)!;
                return provider.tier === 'free' || provider.tier === 'local';
              }).
              slice(0, 6).
              map((q) =>
              <QuotaRow key={q.providerId} quota={q} now={LAB_NOW} />
              )}
            </div>
          </Panel>

          <Panel title="Active canaries" description="Deterministic bucketing by hash(workspace + agent) keeps a user's experience stable." bodyClassName="p-0">
            <ul className="divide-y divide-[var(--border-subtle)]">
              {canaries.map((canary) => {
                const breached = canary.guardrails.filter((g) => g.breached);
                return (
                  <li key={canary.id} className="px-3.5 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium">{canary.label}</p>
                        <p className="num mt-0.5 text-2xs text-tertiary">
                          {AGENTS[canary.agentId].name} · {canary.trafficPct}% traffic · {canary.status}
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() =>
                        setCanaryStatus(
                          canary.id,
                          canary.status === 'running' || canary.status === 'shadow' ? 'halted' : 'running',
                          'Stopped manually'
                        )
                        }>
                        
                        {canary.status === 'running' || canary.status === 'shadow' ?
                        <>
                            <Ban className="mr-1 size-3" aria-hidden />
                            Halt
                          </> :

                        <>
                            <Play className="mr-1 size-3" aria-hidden />
                            Resume
                          </>
                        }
                      </Button>
                    </div>

                    <div className="mt-2">
                      <div className="mb-1.5 flex items-center gap-2">
                        <ModelChip modelId={canary.candidateModelId} />
                        <span className="text-2xs text-tertiary">vs</span>
                        <ModelChip modelId={canary.championModelId} showTier={false} />
                      </div>
                      <SampleGate n={canary.sampleSize} min={canary.minSample}>
                        <ul className="space-y-1">
                          {canary.guardrails.map((g) =>
                          <li key={g.id} className="num flex items-center justify-between text-2xs">
                              <span className={g.breached ? 'text-danger' : 'text-muted-foreground'}>{g.label}</span>
                              <span className="tabular-nums">
                                {g.championValue}
                                {g.unit === '%' ? '%' : g.unit === 'ms' ? 'ms' : ''} →{' '}
                                <span style={{ color: g.breached ? 'var(--danger)' : 'var(--success)' }}>
                                  {g.candidateValue}
                                  {g.unit === '%' ? '%' : g.unit === 'ms' ? 'ms' : ''}
                                </span>
                              </span>
                            </li>
                          )}
                        </ul>
                      </SampleGate>
                    </div>

                    {canary.haltReason &&
                    <p className="mt-2 flex items-start gap-1.5 text-2xs text-danger">
                        <AlertTriangle className="mt-[1px] size-3 shrink-0" aria-hidden />
                        {canary.haltReason}
                      </p>
                    }
                    {breached.length === 0 && canary.status !== 'halted' &&
                    <p className="mt-2 text-2xs text-tertiary">
                        Auto-halt armed on all four guardrails. No breach detected.
                      </p>
                    }
                  </li>);

              })}
            </ul>
          </Panel>

          <Panel title="Throughput" description="Tokens moved through the platform.">
            <StatRow label="Tokens (14d)" value={formatTokens(traces.reduce((s, t) => s + t.tokensIn + t.tokensOut, 0))} />
            <StatRow label="Cache hits" value={`${cacheHits} · ${formatPct(cacheHits / (traces.length || 1), 0)}`} />
            <StatRow label="Traces sampled to datasets" value={traces.filter((t) => t.sampledForDataset).length} />
            <SectionLabel className="mt-2">Verdict mix</SectionLabel>
            <div className="mt-1.5 flex h-2 w-full overflow-hidden rounded-full">
              {(['accepted', 'edited', 'rejected', 'reverted'] as const).map((verdict, i) => {
                const share = traces.filter((t) => t.verdict === verdict).length / (traces.length || 1);
                return (
                  <span
                    key={verdict}
                    style={{
                      width: `${share * 100}%`,
                      background: ['var(--success)', 'var(--primary)', 'var(--warning)', 'var(--danger)'][i]
                    }}
                    title={`${verdict}: ${formatPct(share, 1)}`} />);


              })}
            </div>
          </Panel>
        </div>
      </div>
    </LabPage>);

}