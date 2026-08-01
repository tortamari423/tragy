import { ReactNode } from 'react';
import { AlertTriangle, Check, Minus, X } from 'lucide-react';
import { cn } from '../../lib/cn';
import { formatCents, formatLatency, formatTokens } from '../../engine/format';
import { TIER_META, getProvider, tryGetLabModel } from '../../engine/lab/providers';
import type { GateResult, ProviderTier, QuotaState } from '../../engine/lab/types';
import type { Interval } from '../../engine/lab/stats';
import { formatPct, kappaLabel } from '../../engine/lab/stats';
import { GATE_LABEL } from '../../engine/lab/scoring';

/* ----------------------------------------------------------- tier badge */

export function TierBadge({ tier, className }: {tier: ProviderTier;className?: string;}) {
  const meta = TIER_META[tier];
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-[2px] text-2xs font-medium uppercase tracking-[0.06em]',
        className
      )}
      style={{
        color: meta.color,
        background: `color-mix(in oklab, ${meta.color} 14%, transparent)`,
        boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${meta.color} 34%, transparent)`
      }}
      title={meta.description}>
      
      {meta.badge}
    </span>);

}

export function ModelChip({
  modelId,
  showTier = true,
  className




}: {modelId: string;showTier?: boolean;className?: string;}) {
  const model = tryGetLabModel(modelId);
  if (!model) return <span className="text-xs text-tertiary">unknown model</span>;
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1.5', className)}>
      <span className="truncate text-xs font-medium">{model.displayName}</span>
      {showTier && <TierBadge tier={model.tier} />}
      {model.trainsOnData &&
      <span title="Free-tier traffic may be used for training">
          <AlertTriangle className="size-3 text-warning" aria-hidden />
        </span>
      }
    </span>);

}

export function ProviderChip({ providerId }: {providerId: string;}) {
  const provider = getProvider(providerId as never);
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="text-xs">{provider.label}</span>
      <TierBadge tier={provider.tier} />
    </span>);

}

/* ---------------------------------------------------------------- gates */

const GATE_TONE = {
  pass: 'var(--success)',
  fail: 'var(--danger)',
  warn: 'var(--warning)',
  skip: 'var(--text-tertiary)'
} as const;

export function GateChip({ gate, compact = false }: {gate: GateResult;compact?: boolean;}) {
  const color = GATE_TONE[gate.status];
  const Icon = gate.status === 'pass' ? Check : gate.status === 'fail' ? X : gate.status === 'warn' ? AlertTriangle : Minus;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded border px-1.5 py-[2px] text-2xs font-medium',
        compact && 'px-1'
      )}
      style={{
        color,
        borderColor: `color-mix(in oklab, ${color} 36%, transparent)`,
        background: `color-mix(in oklab, ${color} 10%, transparent)`
      }}
      title={`${GATE_LABEL[gate.id]} — ${gate.detail}`}>
      
      <Icon className="size-2.5" strokeWidth={2.6} aria-hidden />
      {!compact && GATE_LABEL[gate.id]}
    </span>);

}

export function GateStrip({ gates, compact }: {gates: GateResult[];compact?: boolean;}) {
  return (
    <div className="flex flex-wrap gap-1">
      {gates.map((g) =>
      <GateChip key={g.id} gate={g} compact={compact} />
      )}
    </div>);

}

/* --------------------------------------------------------------- scores */

export function ScoreBar({
  value,
  max = 5,
  label,
  tone





}: {value: number;max?: number;label?: string;tone?: string;}) {
  const pct = Math.max(0, Math.min(100, value / max * 100));
  const color =
  tone ?? (pct >= 76 ? 'var(--success)' : pct >= 52 ? 'var(--primary)' : pct >= 32 ? 'var(--warning)' : 'var(--danger)');
  return (
    <div className="flex items-center gap-2">
      {label && <span className="w-[92px] shrink-0 truncate text-2xs text-muted-foreground">{label}</span>}
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--border-subtle)]">
        <div
          className="h-full rounded-full transition-[width] duration-320 ease-entrance"
          style={{ width: `${pct}%`, background: color }} />
        
      </div>
      <span className="num w-8 shrink-0 text-right text-2xs tabular-nums">{value.toFixed(2)}</span>
    </div>);

}

/* ------------------------------------------------- statistical honesty  */

export function CIReadout({
  interval,
  digits = 2,
  suffix = '',
  asPercent = false





}: {interval: Interval;digits?: number;suffix?: string;asPercent?: boolean;}) {
  const fmt = (v: number) => asPercent ? `${(v * 100).toFixed(digits)}%` : v.toFixed(digits);
  return (
    <span className="num inline-flex items-baseline gap-1 tabular-nums">
      <span className="font-medium">
        {fmt(interval.mean)}
        {suffix}
      </span>
      <span className="text-2xs text-tertiary">
        ±{asPercent ? `${(interval.halfWidth * 100).toFixed(digits)}pp` : interval.halfWidth.toFixed(digits)}
      </span>
      <span className="text-2xs text-tertiary">n={interval.n}</span>
    </span>);

}

/** Never show a winner below the minimum sample size. That is a bug, not a result. */
export function SampleGate({
  n,
  min,
  children,
  label = 'winner'





}: {n: number;min: number;children: ReactNode;label?: string;}) {
  if (n >= min) return <>{children}</>;
  return (
    <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-overlay/40 px-3 py-2">
      <p className="text-xs font-medium">Not enough data yet</p>
      <p className="num mt-0.5 text-2xs text-muted-foreground">
        {n} / {min} samples — no {label} will be shown until the minimum is reached.
      </p>
      <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-320 ease-entrance"
          style={{ width: `${Math.min(100, n / min * 100)}%` }} />
        
      </div>
    </div>);

}

export function NoDifference({ reason }: {reason: string;}) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded border border-[var(--border-subtle)] bg-overlay px-2 py-[3px] text-2xs text-muted-foreground">
      <Minus className="size-3" aria-hidden />
      No detectable difference
      <span className="text-tertiary">({reason})</span>
    </span>);

}

export function KappaBadge({ kappa, threshold, n }: {kappa: number;threshold: number;n: number;}) {
  const ok = kappa >= threshold;
  const color = ok ? 'var(--success)' : 'var(--danger)';
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-2xs font-medium"
      style={{
        color,
        background: `color-mix(in oklab, ${color} 12%, transparent)`,
        boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${color} 32%, transparent)`
      }}>
      
      κ = {kappa.toFixed(2)} · {kappaLabel(kappa)} · n={n}
      {!ok && ' · judge unusable'}
    </span>);

}

/* ---------------------------------------------------------------- tiles */

export function MetricTile({
  label,
  value,
  hint,
  tone,
  className






}: {label: string;value: ReactNode;hint?: string;tone?: 'default' | 'success' | 'warning' | 'danger';className?: string;}) {
  const color =
  tone === 'success' ?
  'var(--success)' :
  tone === 'warning' ?
  'var(--warning)' :
  tone === 'danger' ?
  'var(--danger)' :
  undefined;
  return (
    <div
      className={cn(
        'rounded-lg border border-[var(--border-subtle)] bg-raised px-3 py-2.5 shadow-raised',
        className
      )}>
      
      <p className="text-2xs uppercase tracking-[0.08em] text-tertiary">{label}</p>
      <p className="num mt-1 text-lg font-semibold tabular-nums" style={color ? { color } : undefined}>
        {value}
      </p>
      {hint && <p className="mt-0.5 text-2xs text-muted-foreground">{hint}</p>}
    </div>);

}

/* ---------------------------------------------------------------- quota */

export function QuotaRow({ quota, now }: {quota: QuotaState;now: number;}) {
  const provider = getProvider(quota.providerId);
  const limit = quota.requestsLimit;
  const pct = limit ? Math.min(100, quota.requestsUsed / limit * 100) : 0;
  const tone = pct > 88 ? 'var(--danger)' : pct > 65 ? 'var(--warning)' : 'var(--success)';
  const unmetered = limit === null;
  const resetIn = Math.max(0, quota.resetAt - now);
  const hours = Math.floor(resetIn / 3_600_000);
  const mins = Math.floor(resetIn % 3_600_000 / 60_000);

  return (
    <div className="py-2">
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-xs font-medium">{provider.label}</span>
          <TierBadge tier={provider.tier} />
          {quota.coolingDownKeys > 0 &&
          <span className="rounded border border-[var(--warning)]/40 px-1 text-2xs text-warning">
              {quota.coolingDownKeys} key cooling down
            </span>
          }
        </span>
        <span className="num shrink-0 text-2xs text-muted-foreground tabular-nums">
          {unmetered ?
          `${quota.requestsUsed.toLocaleString()} reqs · unmetered` :
          `${quota.requestsUsed.toLocaleString()} / ${limit.toLocaleString()}`}
        </span>
      </div>
      <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
        <div
          className="h-full rounded-full transition-[width] duration-320 ease-entrance"
          style={{ width: `${unmetered ? 8 : pct}%`, background: unmetered ? 'var(--success)' : tone }} />
        
      </div>
      <p className="num mt-1 text-2xs text-tertiary">
        {provider.keyStatus === 'missing' ?
        'No key configured' :
        unmetered ?
        'Local runtime — no daily cap' :
        `resets in ${hours}h ${mins}m`}
        {quota.projectedExhaustionAt &&
        <span className="text-warning">
            {' '}
            · projected exhaustion {new Date(quota.projectedExhaustionAt).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit'
          })}
          </span>
        }
      </p>
    </div>);

}

/* ------------------------------------------------------------ sparkline */

export function Sparkline({
  values,
  className,
  color = 'var(--primary)'




}: {values: number[];className?: string;color?: string;}) {
  if (values.length < 2) return <div className={cn('h-6', className)} />;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const points = values.
  map((v, i) => `${i / (values.length - 1) * 100},${28 - (v - min) / span * 24}`).
  join(' ');
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className={cn('h-7 w-full', className)} aria-hidden>
      <polyline points={points} fill="none" stroke={color} strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
    </svg>);

}

/* --------------------------------------------------------------- format */

export function formatCostAndBudget(cents: number, monthlyBudgetCents: number): string {
  const pct = monthlyBudgetCents > 0 ? cents / monthlyBudgetCents * 100 : 0;
  return `${formatCents(cents, { precise: true })} · ${pct.toFixed(2)}% of budget`;
}

export function CostCell({ cents, budgetCents }: {cents: number;budgetCents: number;}) {
  if (cents === 0) {
    return <span className="num text-xs font-medium text-success">$0.00</span>;
  }
  return (
    <span className="num inline-flex flex-col text-xs tabular-nums">
      <span className="font-medium">{formatCents(cents, { precise: true })}</span>
      <span className="text-2xs text-tertiary">
        {budgetCents > 0 ? formatPct(cents / budgetCents, 2) : '—'} of budget
      </span>
    </span>);

}

export function LatencyCell({ ttft, total }: {ttft: number;total: number;}) {
  return (
    <span className="num inline-flex flex-col text-xs tabular-nums">
      <span className="font-medium">{formatLatency(total)}</span>
      <span className="text-2xs text-tertiary">ttft {formatLatency(ttft)}</span>
    </span>);

}

export function TokenCell({ tin, tout }: {tin: number;tout: number;}) {
  return (
    <span className="num text-xs tabular-nums">
      {formatTokens(tin)} <span className="text-tertiary">in</span> · {formatTokens(tout)}{' '}
      <span className="text-tertiary">out</span>
    </span>);

}