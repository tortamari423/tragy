import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

interface PanelProps {
  children: ReactNode;
  className?: string;
  /** One glass layer only — nested content must stay solid. */
  glass?: boolean;
  title?: string;
  description?: string;
  actions?: ReactNode;
  bodyClassName?: string;
  as?: 'div' | 'section' | 'aside';
}

export function Panel({
  children,
  className,
  glass = false,
  title,
  description,
  actions,
  bodyClassName,
  as: Tag = 'div'
}: PanelProps) {
  return (
    <Tag
      className={cn(
        'rounded-xl border border-[var(--border-subtle)]',
        glass ? 'glass' : 'bg-raised shadow-raised',
        className
      )}>
      
      {(title || actions) &&
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
          <div className="min-w-0">
            {title && <h3 className="truncate text-sm font-medium">{title}</h3>}
            {description &&
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{description}</p>
          }
          </div>
          {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
        </div>
      }
      <div className={cn(title || actions ? 'p-3.5' : 'p-0', bodyClassName)}>{children}</div>
    </Tag>);

}