import { useMemo, useState } from 'react';
import { AlertTriangle, Check, Minus, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { LabPage } from '../../components/lab/LabShell';
import { MetricTile, ModelChip, QuotaRow, TierBadge } from '../../components/lab/LabBits';
import { Panel } from '../../components/primitives/Panel';
import { SectionLabel } from '../../components/primitives/Bits';
import { Button } from '../../components/ui/Button';
import { formatLatency } from '../../engine/format';
import {
  FALLBACK_CHAINS,
  LAB_MODELS,
  LAB_PROVIDERS,
  TIER_META,
  TIER_ORDER,
  allQuotas,
  getLabModel,
  modelsForProvider,
  runDoctor } from
'../../engine/lab/providers';
import { AGENTS } from '../../engine/agents';
import { useLab, LAB_NOW } from '../../state/labStore';
import type { CapabilityProbe } from '../../engine/lab/types';

type ProbeState = CapabilityProbe['streaming'] | 'skip';

function ProbeCell({ state }: {state: ProbeState;}) {
  const map = {
    pass: { icon: Check, color: 'var(--success)', label: 'pass' },
    degraded: { icon: AlertTriangle, color: 'var(--warning)', label: 'degraded' },
    fail: { icon: X, color: 'var(--danger)', label: 'fail' },
    skip: { icon: Minus, color: 'var(--text-tertiary)', label: 'n/a' }
  } as const;
  const entry = map[state];
  const Icon = entry.icon;
  return (
    <span className="inline-flex items-center justify-center" title={entry.label}>
      <Icon className="size-3.5" style={{ color: entry.color }} strokeWidth={2.4} aria-hidden />
      <span className="sr-only">{entry.label}</span>
    </span>);

}

export function LabProvidersPage() {
  const doctorNonce = useLab((s) => s.doctorNonce);
  const rerunDoctor = useLab((s) => s.rerunDoctor);
  const [tierFilter, setTierFilter] = useState<'all' | 'freeOnly'>('freeOnly');

  const quotas = useMemo(() => allQuotas(LAB_NOW), []);
  const probes = useMemo(
    () => LAB_PROVIDERS.flatMap((p) => runDoctor(p.id, doctorNonce)),
    [doctorNonce]
  );

  const visibleProbes = probes.filter((probe) => {
    const model = getLabModel(probe.modelId);
    return tierFilter === 'all' || model.tier === 'free' || model.tier === 'local';
  });

  const reachable = probes.filter((p) => p.reachable).length;
  const trainingRisk = LAB_MODELS.filter((m) => m.trainsOnData).length;
  const freeCapacity = LAB_MODELS.filter((m) => m.isFree).reduce((s, m) => s + (m.freeRpd ?? 0), 0);
  const degraded = probes.filter((p) => p.status === 'degraded').length;

  return (
    <LabPage
      title="Providers & Doctor"
      description="Free tiers are constrained by rate limits, not money. Every model here carries its RPM/RPD, whether the provider trains on free-tier traffic, and a measured capability probe."
      actions={
      <>
          <Button
          variant={tierFilter === 'freeOnly' ? 'secondary' : 'outline'}
          size="sm"
          onClick={() => setTierFilter(tierFilter === 'freeOnly' ? 'all' : 'freeOnly')}>
          
            {tierFilter === 'freeOnly' ? 'Free + local only' : 'All tiers'}
          </Button>
          <Button size="sm" onClick={rerunDoctor}>
            <RefreshCw className="mr-1.5 size-3.5" aria-hidden />
            Run Doctor
          </Button>
        </>
      }>
      
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile label="Models reachable" value={`${reachable}/${probes.length}`} hint="validated keys + probes" />
        <MetricTile
          label="Free daily capacity"
          value={freeCapacity.toLocaleString()}
          hint="requests/day across free tiers"
          tone="success" />
        
        <MetricTile label="Degraded probes" value={degraded} hint="streaming or JSON mode unstable" tone={degraded ? 'warning' : 'default'} />
        <MetricTile
          label="Trains on your data"
          value={trainingRisk}
          hint="free-tier models with a privacy warning"
          tone="warning" />
        
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_360px]">
        <Panel
          title="Capability matrix"
          description="Models × capabilities. A model that fails structured output can never serve a schema-bound agent."
          bodyClassName="p-0">
          
          <div className="scrollbar-slim overflow-x-auto">
            <table className="w-full min-w-[880px] text-left">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-2xs uppercase tracking-[0.06em] text-tertiary">
                  <th scope="col" className="px-3.5 py-2 font-medium">Model</th>
                  <th scope="col" className="px-2 py-2 text-center font-medium">Stream</th>
                  <th scope="col" className="px-2 py-2 text-center font-medium">JSON</th>
                  <th scope="col" className="px-2 py-2 text-center font-medium">Tools</th>
                  <th scope="col" className="px-2 py-2 text-center font-medium">Vision</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Cold</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Warm</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">RPM</th>
                  <th scope="col" className="px-3.5 py-2 font-medium">Note</th>
                </tr>
              </thead>
              <tbody>
                {visibleProbes.map((probe) => {
                  const model = getLabModel(probe.modelId);
                  return (
                    <tr
                      key={probe.modelId}
                      className="border-b border-[var(--border-subtle)] last:border-0 hover:bg-overlay/40">
                      
                      <th scope="row" className="px-3.5 py-2 font-normal">
                        <ModelChip modelId={probe.modelId} />
                        <span className="num mt-0.5 block font-mono text-2xs text-tertiary">
                          {model.modelKey}
                        </span>
                      </th>
                      <td className="px-2 py-2 text-center"><ProbeCell state={probe.streaming} /></td>
                      <td className="px-2 py-2 text-center"><ProbeCell state={probe.structured} /></td>
                      <td className="px-2 py-2 text-center"><ProbeCell state={probe.tools} /></td>
                      <td className="px-2 py-2 text-center"><ProbeCell state={probe.vision} /></td>
                      <td className="num px-2 py-2 text-right text-2xs tabular-nums">
                        {probe.reachable ? formatLatency(probe.coldMs) : '—'}
                      </td>
                      <td className="num px-2 py-2 text-right text-2xs tabular-nums">
                        {probe.reachable ? formatLatency(probe.warmMs) : '—'}
                      </td>
                      <td className="num px-2 py-2 text-right text-2xs tabular-nums">
                        {probe.discoveredRpm ?? '∞'}
                      </td>
                      <td className="px-3.5 py-2 text-2xs text-muted-foreground">{probe.note}</td>
                    </tr>);

                })}
              </tbody>
            </table>
          </div>
        </Panel>

        <div className="space-y-3">
          <Panel title="Free quota today" description="Projected exhaustion at the current burn rate.">
            <div className="divide-y divide-[var(--border-subtle)]">
              {quotas.
              filter((q) => {
                const provider = LAB_PROVIDERS.find((p) => p.id === q.providerId)!;
                return provider.tier === 'free' || provider.tier === 'local';
              }).
              map((q) =>
              <QuotaRow key={q.providerId} quota={q} now={LAB_NOW} />
              )}
            </div>
          </Panel>

          <Panel title="Tiers" description="Cost exposure is never a surprise.">
            <ul className="space-y-2">
              {TIER_ORDER.map((tier) =>
              <li key={tier} className="flex items-start gap-2">
                  <TierBadge tier={tier} />
                  <span className="min-w-0 text-2xs text-muted-foreground">{TIER_META[tier].description}</span>
                </li>
              )}
            </ul>
          </Panel>
        </div>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Panel
          title="Key pool & providers"
          description="Multiple keys per provider are rotated round-robin with per-key quota accounting."
          bodyClassName="p-0">
          
          <ul className="divide-y divide-[var(--border-subtle)]">
            {LAB_PROVIDERS.map((provider) =>
            <li key={provider.id} className="flex items-start justify-between gap-3 px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium">{provider.label}</span>
                    <TierBadge tier={provider.tier} />
                    {provider.trainsOnData &&
                  <span className="inline-flex items-center gap-1 rounded border border-[var(--warning)]/40 px-1 text-2xs text-warning">
                        <ShieldAlert className="size-2.5" aria-hidden />
                        trains on data
                      </span>
                  }
                  </div>
                  <p className="mt-0.5 text-2xs text-muted-foreground">{provider.note}</p>
                  <p className="num mt-0.5 font-mono text-2xs text-tertiary">{provider.baseUrl}</p>
                </div>
                <div className="shrink-0 text-right">
                  <span
                  className="text-2xs font-medium"
                  style={{
                    color:
                    provider.keyStatus === 'valid' ?
                    'var(--success)' :
                    provider.keyStatus === 'not-required' ?
                    'var(--text-tertiary)' :
                    'var(--danger)'
                  }}>
                  
                    {provider.keyStatus}
                  </span>
                  <p className="num text-2xs text-tertiary">
                    {provider.keyStatus === 'not-required' ?
                  'no key' :
                  `${provider.keyCount} key${provider.keyCount === 1 ? '' : 's'}`}
                  </p>
                  <p className="num text-2xs text-tertiary">{modelsForProvider(provider.id).length} models</p>
                </div>
              </li>
            )}
          </ul>
        </Panel>

        <Panel
          title="Fallback chains"
          description="On quota_exhausted the runner advances the chain and records the substitution, so results stay attributable."
          bodyClassName="p-0">
          
          <ul className="divide-y divide-[var(--border-subtle)]">
            {FALLBACK_CHAINS.map((chain) =>
            <li key={chain.agentId} className="px-3.5 py-2.5">
                <SectionLabel>{AGENTS[chain.agentId].name}</SectionLabel>
                <ol className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {chain.models.map((modelId, i) =>
                <li key={modelId} className="flex items-center gap-1.5">
                      {i > 0 && <span className="text-2xs text-tertiary">→</span>}
                      <span className="rounded border border-[var(--border-subtle)] bg-overlay px-1.5 py-[2px]">
                        <ModelChip modelId={modelId} />
                      </span>
                    </li>
                )}
                </ol>
              </li>
            )}
          </ul>
        </Panel>
      </div>
    </LabPage>);

}