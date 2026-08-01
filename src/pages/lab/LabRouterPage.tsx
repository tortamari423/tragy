import { useMemo, useState } from 'react';
import { AlertTriangle, Check, RefreshCw, Zap } from 'lucide-react';
import { LabPage } from '../../components/lab/LabShell';
import { MetricTile, ModelChip, TierBadge } from '../../components/lab/LabBits';
import { Panel } from '../../components/primitives/Panel';
import { SectionLabel, StatRow } from '../../components/primitives/Bits';
import { Button } from '../../components/ui/Button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue } from
'../../components/ui/Select';
import { AGENT_LIST, AGENTS } from '../../engine/agents';
import { formatCents, relativeTime } from '../../engine/format';
import { LAB_MODELS, getLabModel } from '../../engine/lab/providers';
import {
  COMPLEXITIES,
  COMPLEXITY_LABEL,
  acceptanceRate,
  cellFor,
  confusionMatrix,
  costPerAccepted,
  driftAlerts,
  escalationStats,
  freeCellShare } from
'../../engine/lab/routerLab';
import { formatPct } from '../../engine/lab/stats';
import type { AgentId } from '../../engine/types';
import { useLab } from '../../state/labStore';

export function LabRouterPage() {
  const policies = useLab((s) => s.policies);
  const traces = useLab((s) => s.traces);
  const ui = useLab((s) => s.ui);
  const setLabUi = useLab((s) => s.setLabUi);
  const recalibrate = useLab((s) => s.recalibrate);
  const activatePolicy = useLab((s) => s.activatePolicy);
  const overrideCell = useLab((s) => s.overrideCell);

  const [selectedCell, setSelectedCell] = useState<{agentId: AgentId;complexity: number;} | null>(null);

  const policy = policies.find((p) => p.id === ui.selectedPolicyId) ?? policies.find((p) => p.isActive) ?? policies[0];
  const baseline = policies.find((p) => p.version === 1)!;
  const active = policies.find((p) => p.isActive);

  const confusion = useMemo(() => confusionMatrix(traces), [traces]);
  const escalations = useMemo(() => escalationStats(traces), [traces]);
  const alerts = useMemo(() => driftAlerts(policy, traces), [policy, traces]);

  const measuredCostPerAccepted = costPerAccepted(traces);
  const measuredAcceptance = acceptanceRate(traces);
  const savings =
  baseline.costPerAcceptedCents > 0 ?
  1 - policy.costPerAcceptedCents / baseline.costPerAcceptedCents :
  0;

  return (
    <LabPage
      title="Router calibration"
      description="The routing table is derived from the measured capability frontier, not hand-written. Each cell holds the cheapest model that clears the quality floor with a confidence margin."
      actions={
      <>
          <Select value={policy.id} onValueChange={(v) => setLabUi({ selectedPolicyId: v })}>
            <SelectTrigger size="sm" className="w-[220px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {policies.map((p) =>
            <SelectItem key={p.id} value={p.id}>
                  v{p.version} {p.isActive ? '· active' : ''}
                </SelectItem>
            )}
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={recalibrate}>
            <RefreshCw className="mr-1.5 size-3.5" aria-hidden />
            Recalibrate
          </Button>
          <Button size="sm" disabled={policy.isActive} onClick={() => activatePolicy(policy.id)}>
            <Zap className="mr-1.5 size-3.5" aria-hidden />
            Activate v{policy.version}
          </Button>
        </>
      }>
      
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile
          label="Cost / accepted task"
          value={formatCents(policy.costPerAcceptedCents, { precise: true })}
          tone={savings >= 0.4 ? 'success' : 'default'}
          hint={`${formatPct(savings, 0)} vs hand-written baseline`} />
        
        <MetricTile
          label="Acceptance rate"
          value={formatPct(policy.acceptanceRate, 1)}
          tone={policy.acceptanceRate >= baseline.acceptanceRate ? 'success' : 'danger'}
          hint={`baseline ${formatPct(baseline.acceptanceRate, 1)}`} />
        
        <MetricTile
          label="Cells on free tiers"
          value={formatPct(freeCellShare(policy), 0)}
          hint={`${policy.cells.length} cells total`} />
        
        <MetricTile
          label="Classifier accuracy"
          value={formatPct(confusion.accuracy, 1)}
          hint={`${confusion.total} labelled traces`}
          tone={confusion.accuracy < 0.8 ? 'warning' : 'default'} />
        
      </div>

      {alerts.length > 0 &&
      <div className="mb-3 rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/10 px-3 py-2.5">
          <p className="flex items-center gap-2 text-xs font-medium text-warning">
            <AlertTriangle className="size-3.5" aria-hidden />
            {alerts.length} cell{alerts.length === 1 ? '' : 's'} drifted below the success floor
          </p>
          <ul className="mt-1.5 space-y-0.5">
            {alerts.slice(0, 4).map((a) =>
          <li key={`${a.agentId}-${a.complexity}`} className="num text-2xs text-muted-foreground">
                {AGENTS[a.agentId].name} · L{a.complexity} · {getLabModel(a.modelId).displayName} —{' '}
                {formatPct(a.successRate, 1)} vs floor {formatPct(a.floor, 0)}. A re-calibration experiment has
                been queued.
              </li>
          )}
          </ul>
        </div>
      }

      <Panel
        title={`Policy v${policy.version} — calibration heatmap`}
        description={policy.note}
        bodyClassName="p-0">
        
        <div className="scrollbar-slim overflow-x-auto">
          <table className="w-full min-w-[880px] text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-2xs uppercase tracking-[0.06em] text-tertiary">
                <th scope="col" className="px-3.5 py-2 font-medium">Agent</th>
                {COMPLEXITIES.map((c) =>
                <th key={c} scope="col" className="px-2 py-2 font-medium">
                    L{c} · {COMPLEXITY_LABEL[c]}
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {AGENT_LIST.map((agent) =>
              <tr key={agent.id} className="border-b border-[var(--border-subtle)] last:border-0">
                  <th scope="row" className="px-3.5 py-2 font-normal">
                    <span className="text-xs font-medium">{agent.name}</span>
                    <span className="num mt-0.5 block text-2xs text-tertiary">floor {agent.qualityFloor}/5</span>
                  </th>
                  {COMPLEXITIES.map((c) => {
                  const cell = cellFor(policy, agent.id, c);
                  if (!cell) return <td key={c} className="px-2 py-2" />;
                  const model = getLabModel(cell.modelId);
                  const selected =
                  selectedCell?.agentId === agent.id && selectedCell?.complexity === c;
                  return (
                    <td key={c} className="p-1">
                        <button
                        type="button"
                        onClick={() => setSelectedCell({ agentId: agent.id, complexity: c })}
                        className={
                        'focus-ring w-full rounded-lg border p-2 text-left transition-colors duration-120 hover:bg-overlay ' + (
                        selected ? 'border-primary bg-overlay' : 'border-[var(--border-subtle)]')
                        }
                        style={{
                          background: selected ?
                          undefined :
                          `color-mix(in oklab, ${
                          cell.costPerTaskCents === 0 ? 'var(--success)' : 'var(--warning)'} ${
                          Math.round(6 + cell.confidence * 12)}%, transparent)`
                        }}>
                        
                          <span className="flex items-center gap-1.5">
                            <TierBadge tier={model.tier} />
                            {cell.manualOverride &&
                          <span className="rounded border border-[var(--danger)]/40 px-1 text-2xs text-danger">
                                unverified
                              </span>
                          }
                          </span>
                          <span className="mt-1 block truncate text-2xs font-medium">{model.displayName}</span>
                          <span className="num mt-0.5 block text-2xs text-tertiary">
                            q {cell.quality.toFixed(1)} ·{' '}
                            {cell.costPerTaskCents === 0 ? 'free' : formatCents(cell.costPerTaskCents, { precise: true })}
                          </span>
                        </button>
                      </td>);

                })}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      {selectedCell &&
      <Panel
        className="mt-3"
        title={`${AGENTS[selectedCell.agentId].name} · L${selectedCell.complexity}`}
        description="Manual overrides are allowed but marked unverified until an experiment confirms them."
        actions={
        <Button variant="ghost" size="xs" onClick={() => setSelectedCell(null)}>
              Close
            </Button>
        }>
        
          <div className="flex flex-wrap items-center gap-3">
            <Select
            value={cellFor(policy, selectedCell.agentId, selectedCell.complexity)?.modelId ?? ''}
            onValueChange={(v) => overrideCell(policy.id, selectedCell.agentId, selectedCell.complexity, v)}>
            
              <SelectTrigger size="sm" className="w-[300px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LAB_MODELS.map((mm) =>
              <SelectItem key={mm.id} value={mm.id}>
                    {mm.displayName}
                  </SelectItem>
              )}
              </SelectContent>
            </Select>
            <span className="text-2xs text-muted-foreground">
              Overriding replaces a measured choice with a guess. It will show as unverified until an experiment
              confirms it.
            </span>
          </div>
        </Panel>
      }

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Panel
          title="Classifier confusion matrix"
          description="Rows are true complexity, columns are predicted. Under-routing costs an escalation; over-routing wastes spend."
          bodyClassName="p-0">
          
          <div className="px-3.5 py-2.5">
            <table className="w-full text-center text-2xs">
              <thead>
                <tr>
                  <th scope="col" className="p-1 text-tertiary">true \ pred</th>
                  {COMPLEXITIES.map((c) =>
                  <th key={c} scope="col" className="p-1 text-tertiary">
                      L{c}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {confusion.matrix.map((row, i) => {
                  const rowTotal = row.reduce((s, v) => s + v, 0) || 1;
                  return (
                    <tr key={`row-${i}`}>
                      <th scope="row" className="p-1 text-left text-tertiary">
                        L{i + 1}
                      </th>
                      {row.map((value, j) =>
                      <td key={`cell-${i}-${j}`} className="p-1">
                          <span
                          className="num block rounded py-2 tabular-nums"
                          style={{
                            background:
                            i === j ?
                            `color-mix(in oklab, var(--success) ${Math.round(value / rowTotal * 60)}%, transparent)` :
                            `color-mix(in oklab, var(--danger) ${Math.round(value / rowTotal * 70)}%, transparent)`
                          }}>
                          
                            {value}
                          </span>
                        </td>
                      )}
                    </tr>);

                })}
              </tbody>
            </table>
            <div className="mt-3 space-y-1">
              <StatRow
                label="Under-routing cost"
                value={formatCents(confusion.underRouteCostCents)}
                hint="escalation retries caused by predicting too low" />
              
              <StatRow
                label="Over-routing cost"
                value={formatCents(confusion.overRouteCostCents)}
                hint="spend wasted on a model that was not needed" />
              
              <StatRow
                label="Tuning target"
                value="min total cost per accepted task"
                hint="not raw classifier error rate" />
              
            </div>
          </div>
        </Panel>

        <div className="space-y-3">
          <Panel title="Escalation analytics" description="Where the router is guessing too low.">
            <ul className="space-y-2">
              {escalations.
              slice().
              sort((a, b) => b.rate - a.rate).
              slice(0, 6).
              map((s) =>
              <li key={s.agentId}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs">{AGENTS[s.agentId].name}</span>
                      <span className="num text-2xs tabular-nums">
                        {formatPct(s.rate, 1)} · {formatCents(s.extraCostCents)} extra
                      </span>
                    </div>
                    <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
                      <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(100, s.rate * 400)}%`,
                      background: s.rate > 0.15 ? 'var(--danger)' : 'var(--primary)'
                    }} />
                  
                    </div>
                  </li>
              )}
            </ul>
          </Panel>

          <Panel title="Policy versions" description="Every table is traceable to the experiment that produced it." bodyClassName="p-0">
            <ul className="divide-y divide-[var(--border-subtle)]">
              {policies.map((p) =>
              <li key={p.id} className="px-3.5 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <span className="num text-xs font-medium">v{p.version}</span>
                      {p.isActive &&
                    <span className="inline-flex items-center gap-1 rounded border border-[var(--success)]/40 px-1 text-2xs text-success">
                          <Check className="size-2.5" aria-hidden />
                          active
                        </span>
                    }
                    </span>
                    <span className="num text-2xs text-tertiary">{relativeTime(p.createdAt)}</span>
                  </div>
                  <p className="mt-0.5 text-2xs text-muted-foreground">{p.note}</p>
                  <p className="num mt-0.5 text-2xs text-tertiary">
                    {formatCents(p.costPerAcceptedCents, { precise: true })} / accepted ·{' '}
                    {formatPct(p.acceptanceRate, 1)} accepted ·{' '}
                    {p.sourceExperimentId ? `from ${p.sourceExperimentId}` : 'no source experiment'}
                  </p>
                </li>
              )}
            </ul>
          </Panel>

          <Panel title="Measured in production" description="Offline scores are proxies; these are the real numbers.">
            <StatRow label="Cost / accepted (live)" value={formatCents(measuredCostPerAccepted, { precise: true })} />
            <StatRow label="Acceptance (live)" value={formatPct(measuredAcceptance, 1)} />
            <StatRow label="Active policy" value={active ? `v${active.version}` : 'none'} />
            <SectionLabel className="mt-2">Champion chain</SectionLabel>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {Array.from(new Set(policy.cells.map((c) => c.modelId))).
              slice(0, 6).
              map((id) =>
              <span key={id} className="rounded border border-[var(--border-subtle)] bg-overlay px-1.5 py-[2px]">
                    <ModelChip modelId={id} />
                  </span>
              )}
            </div>
          </Panel>
        </div>
      </div>
    </LabPage>);

}