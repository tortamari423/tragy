import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
  ZAxis } from
'recharts';
import { AlertTriangle, Crown, Trophy } from 'lucide-react';
import { LabPage } from '../../components/lab/LabShell';
import {
  CIReadout,
  GateStrip,
  KappaBadge,
  MetricTile,
  ModelChip,
  NoDifference,
  SampleGate,
  ScoreBar,
  TierBadge } from
'../../components/lab/LabBits';
import { Panel } from '../../components/primitives/Panel';
import { SectionLabel } from '../../components/primitives/Bits';
import { Button } from '../../components/ui/Button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue } from
'../../components/ui/Select';
import { formatCents, formatLatency } from '../../engine/format';
import { DIMENSIONS } from '../../engine/lab/scoring';
import { getLabModel } from '../../engine/lab/providers';
import {
  completedRuns,
  deriveJudgements,
  deriveRuns,
  failureClusters,
  judgeHumanKappa,
  pairwiseMatrix,
  positionInconsistencyRate,
  summarize } from
'../../engine/lab/simulate';
import { bonferroni, formatPct, minSampleSize, overlaps, pairedTest, paretoFrontier } from '../../engine/lab/stats';
import { useLab } from '../../state/labStore';

export function LabResultsPage() {
  const experiments = useLab((s) => s.experiments);
  const items = useLab((s) => s.items);
  const annotations = useLab((s) => s.annotations);
  const ui = useLab((s) => s.ui);
  const setLabUi = useLab((s) => s.setLabUi);

  const [drillItemId, setDrillItemId] = useState<string | null>(null);

  const experiment = experiments.find((e) => e.id === ui.activeExperimentId) ?? experiments[0];
  const experimentItems = useMemo(
    () => items.filter((i) => i.datasetId === experiment?.datasetId),
    [items, experiment?.datasetId]
  );

  const analysis = useMemo(() => {
    if (!experiment) return null;
    const all = deriveRuns(experiment, experimentItems);
    const done = completedRuns(experiment, all);
    const summaries = summarize(experiment, done);
    const judgements = deriveJudgements(experiment, summaries, 80);
    return {
      runs: done,
      summaries,
      judgements,
      matrix: pairwiseMatrix(summaries),
      clusters: failureClusters(done),
      kappa: judgeHumanKappa(judgements, annotations),
      inconsistency: positionInconsistencyRate(judgements)
    };
  }, [experiment, experimentItems, annotations]);

  if (!experiment || !analysis) return null;

  const { summaries, matrix, clusters, kappa, inconsistency, runs } = analysis;
  const sorted = [...summaries].sort((a, b) => b.composite.mean - a.composite.mean);
  const leader = sorted[0];
  const runnerUp = sorted[1];
  const minSample = minSampleSize(0.78, 0.05);
  const alpha = bonferroni(0.05, Math.max(1, summaries.length - 1));

  const paretoIdx = paretoFrontier(
    summaries,
    (s) => s.composite.mean,
    (s) => s.costPer1kTasksCents
  );

  const scatterData = summaries.map((s, i) => ({
    key: s.variant.key,
    label: s.variant.label,
    cost: Number((s.costPer1kTasksCents / 100).toFixed(3)),
    quality: Number(s.composite.mean.toFixed(3)),
    tier: s.model.tier,
    onFrontier: paretoIdx.has(i),
    n: s.n
  }));
  const frontierPoints = scatterData.filter((d) => d.onFrontier).sort((a, b) => a.cost - b.cost);
  const dominatedPoints = scatterData.filter((d) => !d.onFrontier);

  const radarData = DIMENSIONS.map((d) => {
    const row: Record<string, string | number> = { dimension: d.short };
    for (const s of sorted.slice(0, 3)) row[s.variant.key] = Number(s.dims[d.id].mean.toFixed(2));
    return row;
  });

  const headToHead =
  leader && runnerUp ?
  pairedTest(
    leader.runs.map((r) => r.composite),
    runnerUp.runs.
    filter((r) => leader.runs.some((x) => x.itemId === r.itemId && x.repeatIndex === r.repeatIndex)).
    map((r) => r.composite),
    alpha
  ) :
  null;

  const drillRuns = drillItemId ? runs.filter((r) => r.itemId === drillItemId && r.repeatIndex === 0) : [];
  const drillItem = experimentItems.find((i) => i.id === drillItemId);

  const cheapestFree = sorted.find((s) => s.isFreeToRun);
  const bestPaid = sorted.find((s) => !s.isFreeToRun);
  const freeMatchesPaid =
  cheapestFree && bestPaid && overlaps(cheapestFree.composite, bestPaid.composite);

  return (
    <LabPage
      title="Results"
      description="Every number carries its sample size and every comparison carries a confidence interval. A difference inside the interval is reported as no difference, never as a winner."
      actions={
      <Select value={experiment.id} onValueChange={(v) => setLabUi({ activeExperimentId: v })}>
          <SelectTrigger size="sm" className="w-[300px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {experiments.map((e) =>
          <SelectItem key={e.id} value={e.id}>
                {e.name}
              </SelectItem>
          )}
          </SelectContent>
        </Select>
      }>
      
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile label="Runs analysed" value={runs.length} hint={`${experimentItems.length} items × ${experiment.repeats} repeats`} />
        <MetricTile
          label="Total spend"
          value={
          summaries.reduce((s, v) => s + v.costCents, 0) === 0 ?
          '$0.00' :
          formatCents(summaries.reduce((s, v) => s + v.costCents, 0))
          }
          tone={summaries.reduce((s, v) => s + v.costCents, 0) === 0 ? 'success' : 'warning'}
          hint="cost of the search itself" />
        
        <MetricTile
          label="Judge reliability"
          value={`κ ${kappa.kappa.toFixed(2)}`}
          tone={kappa.kappa >= experiment.judge.kappaThreshold ? 'success' : 'danger'}
          hint={`vs ${kappa.n} human labels`} />
        
        <MetricTile
          label="Position inconsistency"
          value={formatPct(inconsistency, 1)}
          tone={inconsistency > 0.2 ? 'warning' : 'default'}
          hint="pairwise verdicts that flipped when swapped" />
        
      </div>

      {kappa.kappa < experiment.judge.kappaThreshold &&
      <div className="mb-3 flex items-start gap-2 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3 py-2.5">
          <AlertTriangle className="mt-[2px] size-4 shrink-0 text-danger" aria-hidden />
          <div>
            <p className="text-xs font-medium text-danger">Judge below the usable threshold</p>
            <p className="mt-0.5 text-2xs text-muted-foreground">
              κ = {kappa.kappa.toFixed(2)} against {kappa.n} human labels, threshold{' '}
              {experiment.judge.kappaThreshold}. Judged dimensions are shown but must not be trusted until the
              rubric is fixed. Deterministic gates are unaffected.
            </p>
          </div>
        </div>
      }

      <div className="grid gap-3 lg:grid-cols-[1fr_380px]">
        <Panel
          title="Quality vs cost"
          description="The hero chart. Points on the Pareto frontier are live options; dominated variants are dimmed because something else is better and cheaper.">
          
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 8, right: 16, bottom: 20, left: -10 }}>
                <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="2 4" />
                <XAxis
                  type="number"
                  dataKey="cost"
                  name="Cost per 1k tasks"
                  unit="$"
                  tick={{ fontSize: 10, fill: 'var(--text-tertiary)' }}
                  axisLine={false}
                  tickLine={false}
                  label={{
                    value: '$ per 1,000 tasks',
                    position: 'insideBottom',
                    offset: -12,
                    fill: 'var(--text-tertiary)',
                    fontSize: 10
                  }} />
                
                <YAxis
                  type="number"
                  dataKey="quality"
                  name="Composite"
                  domain={[0, 5]}
                  tick={{ fontSize: 10, fill: 'var(--text-tertiary)' }}
                  axisLine={false}
                  tickLine={false} />
                
                <ZAxis range={[90, 90]} />
                <RTooltip
                  cursor={{ stroke: 'var(--border-strong)' }}
                  contentStyle={{
                    background: 'var(--bg-overlay)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 8,
                    fontSize: 11
                  }}
                  formatter={(value: number, name: string) => [value, name]}
                  labelFormatter={() => ''} />
                
                <Scatter
                  name="Dominated"
                  data={dominatedPoints}
                  fill="var(--text-tertiary)"
                  fillOpacity={0.35}
                  shape="circle" />
                
                <Scatter
                  name="Pareto frontier"
                  data={frontierPoints}
                  fill="var(--primary)"
                  line={{ stroke: 'var(--primary)', strokeWidth: 1.2, strokeDasharray: '3 3' }}
                  shape="circle" />
                
              </ScatterChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap gap-3 text-2xs text-muted-foreground">
            {scatterData.map((d) =>
            <span key={d.key} className="flex items-center gap-1.5">
                <span
                className="size-2 rounded-full"
                style={{ background: d.onFrontier ? 'var(--primary)' : 'var(--text-tertiary)', opacity: d.onFrontier ? 1 : 0.4 }}
                aria-hidden />
              
                {d.key} · {d.label}
              </span>
            )}
          </div>
          {freeMatchesPaid && cheapestFree && bestPaid &&
          <p className="mt-3 rounded-lg border border-[var(--success)]/35 bg-[var(--success)]/10 px-3 py-2 text-2xs text-muted-foreground">
              <span className="font-medium text-success">Free matches paid.</span>{' '}
              {cheapestFree.model.displayName} ({cheapestFree.composite.mean.toFixed(2)} ±
              {cheapestFree.composite.halfWidth.toFixed(2)}) overlaps {bestPaid.model.displayName} (
              {bestPaid.composite.mean.toFixed(2)} ±{bestPaid.composite.halfWidth.toFixed(2)}) on this agent
              role at $0.00 versus {formatCents(bestPaid.costPer1kTasksCents)} per 1k tasks.
            </p>
          }
        </Panel>

        <div className="space-y-3">
          <Panel title="Head to head" description="Paired test on shared items, Bonferroni-corrected.">
            {headToHead && leader && runnerUp ?
            <SampleGate n={headToHead.n} min={Math.min(minSample, 60)}>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-medium">
                      <Crown className="size-3.5 text-warning" aria-hidden />
                      {leader.variant.key} · {leader.variant.label}
                    </span>
                    <TierBadge tier={leader.model.tier} />
                  </div>
                  <p className="num text-2xs text-muted-foreground">
                    vs {runnerUp.variant.key} · {runnerUp.variant.label}
                  </p>
                  {headToHead.significant ?
                <p className="num text-xs">
                      Δ composite {headToHead.delta > 0 ? '+' : ''}
                      {headToHead.delta.toFixed(3)} · p = {headToHead.p.toFixed(4)} · α = {alpha.toFixed(4)} · n ={' '}
                      {headToHead.n}
                    </p> :

                <NoDifference reason={`p = ${headToHead.p.toFixed(3)} ≥ α ${alpha.toFixed(3)}`} />
                }
                </div>
              </SampleGate> :

            <p className="text-xs text-muted-foreground">Need at least two variants.</p>
            }
          </Panel>

          <Panel title="Judge calibration" description="Validated against human labels before its scores count.">
            <KappaBadge kappa={kappa.kappa} threshold={experiment.judge.kappaThreshold} n={kappa.n} />
            <ul className="mt-2.5 space-y-1 text-2xs text-muted-foreground">
              <li>Judge model: {getLabModel(experiment.judge.judgeModelId).displayName}</li>
              <li>Mode: {experiment.judge.mode}, positions swapped</li>
              <li>Position-inconsistent verdicts discarded: {formatPct(inconsistency, 1)}</li>
              <li>Judge never sees model, provider or cost</li>
            </ul>
          </Panel>
        </div>
      </div>

      <Panel
        className="mt-3"
        title="Leaderboard"
        description="Composite is the weighted rubric mean. Every cell shows its interval and sample size."
        bodyClassName="p-0">
        
        <div className="scrollbar-slim overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-2xs uppercase tracking-[0.06em] text-tertiary">
                <th scope="col" className="px-3.5 py-2 font-medium">Variant</th>
                <th scope="col" className="px-2 py-2 font-medium">Composite</th>
                <th scope="col" className="px-2 py-2 font-medium">Win rate</th>
                <th scope="col" className="px-2 py-2 font-medium">Gates</th>
                <th scope="col" className="px-2 py-2 font-medium">Parse</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">$/1k tasks</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">p50</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">p95</th>
                <th scope="col" className="px-3.5 py-2 text-right font-medium">n</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((s, rank) => {
                const dominated = !paretoIdx.has(summaries.indexOf(s));
                return (
                  <tr
                    key={s.variant.key}
                    className={
                    'border-b border-[var(--border-subtle)] last:border-0 hover:bg-overlay/40 ' + (
                    dominated ? 'opacity-60' : '')
                    }>
                    
                    <th scope="row" className="px-3.5 py-2.5 font-normal">
                      <span className="flex items-center gap-2">
                        {rank === 0 && <Trophy className="size-3.5 text-warning" aria-hidden />}
                        <span className="num text-xs font-medium">{s.variant.key}</span>
                        <ModelChip modelId={s.variant.modelId} />
                      </span>
                      <span className="num mt-0.5 block text-2xs text-tertiary">
                        {s.variant.label} · temp {s.variant.params.temperature} · {s.variant.fewShot}-shot · ctx{' '}
                        {s.variant.contextBudget / 1000}k
                        {s.fallbackCount > 0 && ` · ${s.fallbackCount} fallbacks`}
                      </span>
                    </th>
                    <td className="px-2 py-2.5">
                      <CIReadout interval={s.composite} />
                    </td>
                    <td className="num px-2 py-2.5 tabular-nums">{formatPct(s.winRate, 1)}</td>
                    <td className="px-2 py-2.5">
                      <CIReadout interval={s.gatePassRate} asPercent digits={1} />
                    </td>
                    <td className="px-2 py-2.5">
                      <CIReadout interval={s.parseRate} asPercent digits={1} />
                    </td>
                    <td className="num px-2 py-2.5 text-right tabular-nums">
                      {s.costPer1kTasksCents === 0 ?
                      <span className="text-success">$0.00</span> :

                      formatCents(s.costPer1kTasksCents)
                      }
                    </td>
                    <td className="num px-2 py-2.5 text-right tabular-nums">{formatLatency(s.p50)}</td>
                    <td className="num px-2 py-2.5 text-right tabular-nums">{formatLatency(s.p95)}</td>
                    <td className="num px-3.5 py-2.5 text-right tabular-nums">{s.n}</td>
                  </tr>);

              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Panel title="Per-dimension profile" description="Top three variants across the rubric.">
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData} outerRadius="72%">
                <PolarGrid stroke="var(--border-subtle)" />
                <PolarAngleAxis dataKey="dimension" tick={{ fontSize: 10, fill: 'var(--text-tertiary)' }} />
                <PolarRadiusAxis domain={[0, 5]} tick={{ fontSize: 9, fill: 'var(--text-tertiary)' }} axisLine={false} />
                {sorted.slice(0, 3).map((s, i) =>
                <Radar
                  key={s.variant.key}
                  name={s.variant.key}
                  dataKey={s.variant.key}
                  stroke={`var(--chart-${i + 1})`}
                  fill={`var(--chart-${i + 1})`}
                  fillOpacity={0.14}
                  strokeWidth={1.4} />

                )}
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          title="Pairwise win matrix"
          description="Row beats column. Cells with a high position-swap inconsistency are unreliable."
          bodyClassName="p-0">
          
          <div className="scrollbar-slim overflow-x-auto px-3.5 py-2.5">
            <table className="w-full text-center text-2xs">
              <thead>
                <tr>
                  <th scope="col" className="p-1.5" />
                  {summaries.map((s) =>
                  <th key={s.variant.key} scope="col" className="p-1.5 font-medium text-tertiary">
                      {s.variant.key}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {summaries.map((rowVariant) =>
                <tr key={rowVariant.variant.key}>
                    <th scope="row" className="p-1.5 text-left font-medium text-tertiary">
                      {rowVariant.variant.key}
                    </th>
                    {summaries.map((colVariant) => {
                    if (rowVariant.variant.key === colVariant.variant.key) {
                      return (
                        <td key={colVariant.variant.key} className="p-1">
                            <span className="block rounded bg-[var(--border-subtle)] py-2 text-tertiary">—</span>
                          </td>);

                    }
                    const cell = matrix.find(
                      (c) => c.a === rowVariant.variant.key && c.b === colVariant.variant.key
                    );
                    const rate = cell?.winRate ?? 0;
                    const unreliable = (cell?.inconsistency ?? 0) > 0.25;
                    return (
                      <td key={colVariant.variant.key} className="p-1">
                          <span
                          className="num block rounded py-2 tabular-nums"
                          style={{
                            background: `color-mix(in oklab, ${
                            rate > 0.5 ? 'var(--success)' : 'var(--danger)'} ${
                            Math.abs(rate - 0.5) * 90}%, transparent)`,
                            color: 'var(--foreground)',
                            opacity: unreliable ? 0.5 : 1
                          }}
                          title={`${cell?.n ?? 0} paired comparisons · ${formatPct(
                            cell?.inconsistency ?? 0,
                            1
                          )} position-inconsistent`}>
                          
                            {formatPct(rate, 0)}
                          </span>
                        </td>);

                  })}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Panel
          title="Failure clusters"
          description="Grouped by error signature. This is what actually drives the next prompt fix."
          bodyClassName="p-0">
          
          {clusters.length === 0 ?
          <p className="px-3.5 py-4 text-xs text-muted-foreground">No failures recorded in this run.</p> :

          <ul className="divide-y divide-[var(--border-subtle)]">
              {clusters.slice(0, 8).map((cluster) =>
            <li key={cluster.signature} className="px-3.5 py-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <span className="min-w-0 text-xs">{cluster.signature}</span>
                    <span className="num shrink-0 text-xs font-medium tabular-nums">{cluster.count}</span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {Object.entries(cluster.variants).map(([key, count]) =>
                <span
                  key={key}
                  className="num rounded border border-[var(--border-subtle)] px-1.5 text-2xs text-tertiary">
                  
                        {key}: {count}
                      </span>
                )}
                    <button
                  type="button"
                  className="focus-ring text-2xs text-primary hover:underline"
                  onClick={() => {
                    const run = runs.find((r) => r.id === cluster.exampleRunIds[0]);
                    if (run) setDrillItemId(run.itemId);
                  }}>
                  
                      see example
                    </button>
                  </div>
                </li>
            )}
            </ul>
          }
        </Panel>

        <Panel
          title="Per-item drill-down"
          description="Pick an item to see every variant output, its gates and the judge's evidence."
          bodyClassName="p-0">
          
          <div className="border-b border-[var(--border-subtle)] px-3.5 py-2.5">
            <Select value={drillItemId ?? ''} onValueChange={(v) => setDrillItemId(v)}>
              <SelectTrigger size="sm" className="w-full">
                <SelectValue placeholder="Choose a dataset item…" />
              </SelectTrigger>
              <SelectContent>
                {experimentItems.slice(0, 40).map((i) =>
                <SelectItem key={i.id} value={i.id}>
                    L{i.difficulty} · {i.input.slice(0, 52)}
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
          </div>
          {drillItem ?
          <div className="scrollbar-slim max-h-[420px] space-y-3 overflow-y-auto px-3.5 py-2.5">
              <p className="text-xs">{drillItem.input}</p>
              {drillRuns.map((r) =>
            <div key={r.id} className="rounded-lg border border-[var(--border-subtle)] bg-overlay p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <span className="num text-xs font-medium">{r.variantKey}</span>
                      <ModelChip modelId={r.modelId} />
                    </span>
                    <span className="num text-2xs tabular-nums">{r.composite.toFixed(2)}</span>
                  </div>
                  <div className="mt-2">
                    <GateStrip gates={r.gates} compact />
                  </div>
                  <div className="mt-2 space-y-1">
                    {DIMENSIONS.slice(0, 4).map((d) =>
                <ScoreBar key={d.id} label={d.short} value={r.scores[d.id]} />
                )}
                  </div>
                  <pre className="scrollbar-slim mt-2 max-h-[120px] overflow-auto rounded border border-[var(--border-subtle)] bg-base p-2 font-mono text-2xs">
                    <code>{r.output}</code>
                  </pre>
                </div>
            )}
            </div> :

          <p className="px-3.5 py-4 text-xs text-muted-foreground">
              No item selected. Pick one above, or jump in from a failure cluster.
            </p>
          }
        </Panel>
      </div>

      <Panel className="mt-3" title="Dimension breakdown" description="Weighted composite is not the whole story.">
        <div className="grid gap-x-6 gap-y-2 md:grid-cols-2 xl:grid-cols-3">
          {DIMENSIONS.map((d) =>
          <div key={d.id}>
              <SectionLabel className="mb-1">{d.label}</SectionLabel>
              <div className="space-y-1">
                {sorted.map((s) =>
              <ScoreBar key={s.variant.key} label={s.variant.key} value={s.dims[d.id].mean} />
              )}
              </div>
            </div>
          )}
        </div>
      </Panel>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm">
          Export markdown report
        </Button>
        <Button variant="outline" size="sm">
          Export JSON
        </Button>
        <span className="text-2xs text-tertiary">
          Every run is replayable from its stored prompt, context bundle and params.
        </span>
      </div>
    </LabPage>);

}