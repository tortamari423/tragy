import { ReactNode } from "react";
import { cn } from "../../lib/cn";
import { BoxIcon } from "lucide-react";
interface EmptyStateProps {
  icon: BoxIcon;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
  tone?: 'default' | 'error';
}
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  compact = false,
  tone = 'default'
}: EmptyStateProps) {
  return <div className={cn('flex flex-col items-center justify-center text-center', compact ? 'gap-2 px-4 py-6' : 'gap-3 px-6 py-12', className)}>
      <div className={cn('flex items-center justify-center rounded-xl border', compact ? 'size-8' : 'size-11', tone === 'error' ? 'border-[var(--danger)]/40 bg-[var(--danger)]/10 text-danger' : 'border-[var(--border-subtle)] bg-overlay text-muted-foreground')}>
        <Icon className={compact ? 'size-4' : 'size-5'} strokeWidth={1.75} aria-hidden />
      </div>
      <div className="max-w-[42ch]">
        <p className={cn('font-medium', compact ? 'text-sm' : 'text-md')}>{title}</p>
        <p className={cn('mt-1 text-muted-foreground', compact ? 'text-xs' : 'text-sm')}>{description}</p>
      </div>
      {action && <div className="mt-1">{action}</div>}
    </div>;
}