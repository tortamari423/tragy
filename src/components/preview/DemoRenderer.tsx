import { ArrowUpRight, Search, TriangleAlert } from 'lucide-react';
import { cn } from '../../lib/cn';

const ROWS = [
{ service: 'api-gateway', env: 'prod', spend: '$4,180', change: '+6.2%' },
{ service: 'ingest-worker', env: 'prod', spend: '$2,940', change: '−1.4%' },
{ service: 'search-index', env: 'staging', spend: '$1,120', change: '+18.9%' },
{ service: 'billing-cron', env: 'prod', spend: '$612', change: '−0.3%' }];


const SERIES = [32, 48, 41, 62, 58, 74, 69, 88, 81, 96, 92, 104];

/** Real React rendered from the registry — no bundler, no iframe sandbox. */
export function DemoRenderer({ demo, variant }: {demo: string;variant: string;}) {
  const compact = variant === 'compact';

  if (demo === 'button') {
    return (
      <div className="flex flex-wrap items-center gap-2" data-tokens="color.primary, radius.md, motion.micro">
        <button
          type="button"
          className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-transform duration-120 active:scale-[0.98]"
          data-tokens="color.primary, color.primary-foreground, radius.md">
          
          Primary action
        </button>
        <button
          type="button"
          className="rounded-md border border-[var(--border-strong)] px-3 py-1.5 text-sm transition-colors duration-120 hover:bg-overlay"
          data-tokens="color.border, radius.md">
          
          Secondary
        </button>
        <button
          type="button"
          className="rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors duration-120 hover:bg-overlay"
          data-tokens="color.muted">
          
          Ghost
        </button>
        <button
          type="button"
          className="rounded-md bg-danger/15 px-3 py-1.5 text-sm text-danger"
          data-tokens="color.danger, radius.md">
          
          Danger
        </button>
      </div>);

  }

  if (demo === 'stat') {
    return (
      <div className="grid w-full gap-3 sm:grid-cols-2" data-tokens="color.surface, radius.lg, space.4">
        {[
        { label: 'Monthly spend', value: '$18,420', delta: '+4.1%', alert: false },
        { label: 'Error budget', value: '38%', delta: '−12%', alert: true }].
        map((metric) =>
        <div
          key={metric.label}
          className={cn(
            'rounded-xl border bg-raised p-4',
            metric.alert && variant === 'alerting' ? 'border-[var(--warning)]/50' : 'border-[var(--border-subtle)]'
          )}
          data-tokens="color.surface, color.border, radius.lg, type.metric">
          
            <p className="text-2xs uppercase tracking-[0.08em] text-tertiary">{metric.label}</p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="num text-2xl font-semibold tracking-tight">{metric.value}</span>
              <span className={cn('num text-xs', metric.delta.startsWith('+') ? 'text-success' : 'text-danger')}>
                {metric.delta}
              </span>
            </div>
            <div className="mt-3 flex h-8 items-end gap-[3px]" data-tokens="color.chart1">
              {SERIES.map((point, index) =>
            <span
              key={index}
              className="flex-1 rounded-sm bg-primary/45"
              style={{ height: `${point / 110 * 100}%` }} />

            )}
            </div>
          </div>
        )}
      </div>);

  }

  if (demo === 'table') {
    return (
      <div
        className="w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-raised"
        data-tokens="color.border, radius.lg, type.sm">
        
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-[var(--border-subtle)]">
              {['Service', 'Environment', 'Spend', 'Change'].map((head) =>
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
            {ROWS.map((row) =>
            <tr
              key={row.service}
              className="border-b border-[var(--border-subtle)] last:border-0 hover:bg-overlay/60">
              
                <td className="px-3 py-2 font-mono text-xs">{row.service}</td>
                <td className="px-3 py-2 text-xs text-muted-foreground">{row.env}</td>
                <td className="num px-3 py-2 text-xs">{row.spend}</td>
                <td
                className={cn(
                  'num px-3 py-2 text-xs',
                  row.change.startsWith('+') ? 'text-success' : 'text-danger'
                )}>
                
                  {row.change}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>);

  }

  if (demo === 'input') {
    return (
      <div className="w-full max-w-sm space-y-3" data-tokens="color.input, radius.md, ring.accent">
        <label className="block">
          <span className="text-xs text-muted-foreground">Workspace name</span>
          <input
            className="mt-1 w-full rounded-md border border-[var(--border-strong)] bg-base px-2.5 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            defaultValue="Acme Labs"
            data-tokens="color.input, radius.md, ring.accent" />
          
        </label>
        <label className="block">
          <span className="text-xs text-muted-foreground">Search services</span>
          <span className="relative mt-1 block">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-tertiary" aria-hidden />
            <input
              className="w-full rounded-md border border-[var(--border-strong)] bg-base py-1.5 pl-8 pr-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              placeholder="api-gateway" />
            
          </span>
        </label>
        <label className="block">
          <span className="text-xs text-danger">Threshold</span>
          <input
            aria-invalid
            className="mt-1 w-full rounded-md border border-[var(--danger)] bg-base px-2.5 py-1.5 text-sm outline-none"
            defaultValue="-4" />
          
          <span className="mt-1 block text-2xs text-danger">Must be a positive number.</span>
        </label>
      </div>);

  }

  if (demo === 'modal') {
    return (
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-strong)] bg-overlay p-4 shadow-overlay" data-tokens="color.overlay, shadow.overlay, motion.emphasized">
        <h3 className="text-md font-semibold tracking-tight">Delete alert rule?</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          This removes the rule and its notification history. Type the rule name to confirm.
        </p>
        <input
          className="mt-3 w-full rounded-md border border-[var(--border-strong)] bg-base px-2.5 py-1.5 text-sm outline-none"
          placeholder="p99-latency-prod" />
        
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" className="rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-raised">
            Cancel
          </button>
          <button type="button" className="rounded-md bg-danger px-3 py-1.5 text-sm text-primary-foreground">
            Delete rule
          </button>
        </div>
      </div>);

  }

  if (demo === 'nav') {
    return (
      <div className="w-full" data-tokens="color.primary, motion.standard">
        <div className="flex items-center gap-1 border-b border-[var(--border-subtle)]">
          {['Overview', 'Services', 'Alerts', 'Reports'].map((tab, index) =>
          <button
            key={tab}
            type="button"
            className={cn(
              'relative px-3 py-2 text-sm transition-colors duration-120',
              index === 0 ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}>
            
              {tab}
              {index === 0 &&
            <span className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-primary" aria-hidden />
            }
            </button>
          )}
        </div>
        <nav aria-label="Breadcrumb" className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
          <span>Workspaces</span>
          <span className="text-tertiary">/</span>
          <span>Acme Labs</span>
          <span className="text-tertiary">/</span>
          <span className="text-foreground">api-gateway</span>
        </nav>
      </div>);

  }

  if (demo === 'badge') {
    return (
      <div className="flex flex-wrap items-center gap-2" data-tokens="color.success, color.warning, color.danger">
        {[
        { label: 'Healthy', tone: 'success' },
        { label: 'Degraded', tone: 'warning' },
        { label: 'Down', tone: 'danger' },
        { label: 'Unknown', tone: 'muted' }].
        map((badge) =>
        <span
          key={badge.label}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full border px-2 py-[3px] text-2xs',
            badge.tone === 'success' && 'border-[var(--success)]/40 text-success',
            badge.tone === 'warning' && 'border-[var(--warning)]/40 text-warning',
            badge.tone === 'danger' && 'border-[var(--danger)]/40 text-danger',
            badge.tone === 'muted' && 'border-[var(--border-subtle)] text-muted-foreground'
          )}>
          
            <span
            className={cn(
              'size-1.5 rounded-full',
              badge.tone === 'success' && 'bg-success',
              badge.tone === 'warning' && 'bg-warning',
              badge.tone === 'danger' && 'bg-danger',
              badge.tone === 'muted' && 'bg-border-strong'
            )} />
          
            {badge.label}
          </span>
        )}
      </div>);

  }

  if (demo === 'chart') {
    return (
      <div className="w-full rounded-xl border border-[var(--border-subtle)] bg-raised p-4" data-tokens="color.chart1, color.chart2, radius.lg">
        <p className="text-xs text-muted-foreground">Spend by day</p>
        <div className="mt-3 flex h-32 items-end gap-1.5">
          {SERIES.map((point, index) =>
          <span key={index} className="flex flex-1 flex-col justify-end gap-0.5">
              <span className="w-full rounded-t-sm bg-primary" style={{ height: `${point / 110 * 70}%` }} />
              <span className="w-full rounded-b-sm bg-chart-2/70" style={{ height: `${point / 110 * 30}%` }} />
            </span>
          )}
        </div>
      </div>);

  }

  if (demo === 'toolbar') {
    return (
      <div
        className={cn(
          'flex w-full flex-wrap items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-raised px-2',
          compact ? 'py-1' : 'py-2'
        )}
        data-tokens="color.border, space.2">
        
        {['Last 30 days', 'prod', 'api-*'].map((chip) =>
        <span
          key={chip}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-2 py-[3px] text-2xs text-muted-foreground">
          
            {chip}
            <span className="num rounded bg-overlay px-1 text-2xs">12</span>
          </span>
        )}
        <span className="flex-1" />
        <button type="button" className="rounded-md border border-[var(--border-strong)] px-2 py-1 text-2xs">
          Export
        </button>
        <button type="button" className="rounded-md bg-primary px-2 py-1 text-2xs text-primary-foreground">
          New rule
        </button>
      </div>);

  }

  if (demo === 'empty') {
    return (
      <div
        className="flex w-full flex-col items-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] px-6 py-10 text-center"
        data-tokens="type.md, color.muted, space.6">
        
        <TriangleAlert className="size-5 text-tertiary" aria-hidden />
        <p className="text-md font-medium">No services recorded</p>
        <p className="max-w-[36ch] text-sm text-muted-foreground">
          Nothing reported spend in this period. Widen the date range or check the ingestion status.
        </p>
        <button
          type="button"
          className="mt-1 inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground">
          
          Change range
          <ArrowUpRight className="size-3.5" aria-hidden />
        </button>
      </div>);

  }

  return (
    <div className="w-full rounded-xl border border-[var(--border-subtle)] bg-raised p-4" data-tokens="color.surface, radius.lg, space.4">
      <p className="text-2xs uppercase tracking-[0.08em] text-tertiary">Panel</p>
      <p className="mt-1 text-sm text-muted-foreground">
        Generated surface rendering against the project design tokens.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <div className="rounded-lg border border-[var(--border-subtle)] bg-base p-3">
          <p className="num text-xl font-semibold">98.6%</p>
          <p className="text-2xs text-muted-foreground">Availability</p>
        </div>
        <div className="rounded-lg border border-[var(--border-subtle)] bg-base p-3">
          <p className="num text-xl font-semibold">412ms</p>
          <p className="text-2xs text-muted-foreground">p99 latency</p>
        </div>
      </div>
    </div>);

}