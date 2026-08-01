import { Code2, Component, FileText, Gauge, GitMerge, Map as MapIcon, Palette, ScanSearch, ShieldCheck, BoxIcon } from "lucide-react";
import { ReactNode } from "react";
import { cn } from "../../lib/cn";
import { MODE_META } from "../../engine/agents";
import { AgentId, Mode, StepStatus } from "../../engine/types";
export const AGENT_ICON: Record<AgentId, BoxIcon> = {
  promptIntelligence: ScanSearch,
  planner: MapIcon,
  design: Palette,
  component: Component,
  programming: Code2,
  integration: GitMerge,
  qualityReview: ShieldCheck,
  summarizer: FileText,
  classifier: Gauge
};
export function AgentAvatar({
  agent,
  size = 'md',
  accent




}: {agent: AgentId;size?: 'sm' | 'md';accent?: string;}) {
  const Icon = AGENT_ICON[agent];
  return <span className={cn('inline-flex shrink-0 items-center justify-center rounded-md border', size === 'sm' ? 'size-5' : 'size-6')} style={{
    borderColor: accent ? `color-mix(in oklab, ${accent} 45%, transparent)` : 'var(--border-subtle)',
    background: accent ? `color-mix(in oklab, ${accent} 14%, transparent)` : 'var(--bg-overlay)',
    color: accent ?? 'var(--text-tertiary)'
  }} aria-hidden>
      <Icon className={size === 'sm' ? 'size-3' : 'size-3.5'} strokeWidth={2} />
    </span>;
}
export function StatusDot({
  status


}: {status: StepStatus;}) {
  const color = status === 'done' ? 'var(--success)' : status === 'running' ? 'var(--primary)' : status === 'failed' ? 'var(--danger)' : status === 'skipped' ? 'var(--text-tertiary)' : 'var(--border-strong)';
  return <span className="relative inline-flex size-1.5 shrink-0" aria-hidden>
      <span className="absolute inset-0 rounded-full" style={{
      background: color
    }} />
      {status === 'running' && <span className="absolute -inset-1 animate-ping rounded-full opacity-40" style={{
      background: color
    }} />}
    </span>;
}
export function ModeBadge({
  mode,
  className



}: {mode: Mode;className?: string;}) {
  const meta = MODE_META[mode];
  return <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2 py-[3px] text-2xs font-medium', className)} style={{
    borderColor: `color-mix(in oklab, ${meta.accentVar} 45%, transparent)`,
    color: meta.accentVar,
    background: `color-mix(in oklab, ${meta.accentVar} 12%, transparent)`
  }}>
      <span className="size-1 rounded-full" style={{
      background: meta.accentVar
    }} />
      {meta.short}
    </span>;
}
export function KeyHint({
  children,
  className



}: {children: ReactNode;className?: string;}) {
  return <kbd className={cn('inline-flex h-[18px] min-w-[18px] items-center justify-center rounded border border-[var(--border-subtle)] bg-overlay px-1 font-mono text-2xs text-muted-foreground', className)}>
      {children}
    </kbd>;
}
export function Meter({
  value,
  max,
  tone = 'primary',
  className





}: {value: number;max: number;tone?: 'primary' | 'warning' | 'danger' | 'success';className?: string;}) {
  const pct = Math.min(100, max <= 0 ? 0 : value / max * 100);
  const color = tone === 'warning' ? 'var(--warning)' : tone === 'danger' ? 'var(--danger)' : tone === 'success' ? 'var(--success)' : 'var(--primary)';
  return <div className={cn('h-1 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]', className)} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full transition-[width] duration-320 ease-entrance" style={{
      width: `${pct}%`,
      background: color
    }} />
    </div>;
}
export function StatRow({
  label,
  value,
  hint




}: {label: string;value: ReactNode;hint?: string;}) {
  return <div className="flex items-baseline justify-between gap-3 py-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="num text-xs font-medium" title={hint}>
        {value}
      </span>
    </div>;
}
export function SectionLabel({
  children,
  className



}: {children: ReactNode;className?: string;}) {
  return <p className={cn('text-2xs font-medium uppercase tracking-[0.08em] text-tertiary', className)}>
      {children}
    </p>;
}

/** Scroll container with masked fade edges. */
export function ScrollPane({
  children,
  className



}: {children: ReactNode;className?: string;}) {
  return <div className={cn('scrollbar-slim min-h-0 flex-1 overflow-y-auto', className)}>{children}</div>;
}