import { useMemo, useState } from 'react';
import { Grid3x3, Laptop, Monitor, MonitorPlay, Smartphone, Tablet, Moon, Sun } from 'lucide-react';
import { cn } from '../../lib/cn';
import { useActiveProject, useStudio } from '../../state/store';
import { EmptyState } from '../primitives/EmptyState';
import { SectionLabel } from '../primitives/Bits';
import { Button } from '../ui/Button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/Select';
import { DemoRenderer } from './DemoRenderer';

const VIEWPORTS = [
{ id: 'mobile', label: 'Mobile', width: 390, icon: Smartphone },
{ id: 'tablet', label: 'Tablet', width: 834, icon: Tablet },
{ id: 'desktop', label: 'Desktop', width: 1440, icon: Monitor },
{ id: 'full', label: 'Full', width: 0, icon: Laptop }] as
const;

export function PreviewTab() {
  const project = useActiveProject();
  const components = useStudio((s) => s.components);
  const setUi = useStudio((s) => s.setUi);
  const scoped = useMemo(
    () => components.filter((c) => c.projectId === project.id),
    [components, project.id]
  );

  const [selectedId, setSelectedId] = useState(scoped[0]?.id ?? '');
  const [viewport, setViewport] = useState<(typeof VIEWPORTS)[number]['id']>('desktop');
  const [zoom, setZoom] = useState(1);
  const [grid, setGrid] = useState(false);
  const [light, setLight] = useState(false);
  const [variant, setVariant] = useState('default');
  const [hoveredTokens, setHoveredTokens] = useState<string | null>(null);

  const selected = scoped.find((c) => c.id === selectedId) ?? scoped[0];

  if (!selected) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <EmptyState
          icon={MonitorPlay}
          title="Nothing to preview"
          description="Generated and registry components render here as real React, with viewport presets and a token inspector."
          action={
          <Button size="sm" variant="outline" onClick={() => setUi({ activeTab: 'chat' })}>
              Generate a component
            </Button>
          } />
        
      </div>);

  }

  const preset = VIEWPORTS.find((v) => v.id === viewport)!;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] px-3 py-2">
        <Select value={selected.id} onValueChange={setSelectedId}>
          <SelectTrigger size="sm" className="w-[180px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {scoped.map((component) =>
            <SelectItem key={component.id} value={component.id}>
                {component.name}
              </SelectItem>
            )}
          </SelectContent>
        </Select>

        <Select value={variant} onValueChange={setVariant}>
          <SelectTrigger size="sm" className="w-[140px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {selected.variants.map((v) =>
            <SelectItem key={v} value={v}>
                {v}
              </SelectItem>
            )}
          </SelectContent>
        </Select>

        <div className="flex items-center gap-0.5 rounded-lg border border-[var(--border-subtle)] p-0.5">
          {VIEWPORTS.map((option) =>
          <button
            key={option.id}
            type="button"
            aria-pressed={viewport === option.id}
            aria-label={option.label}
            onClick={() => setViewport(option.id)}
            className={cn(
              'focus-ring flex items-center gap-1 rounded-md px-1.5 py-1 text-2xs transition-colors duration-120',
              viewport === option.id ? 'bg-overlay text-foreground' : 'text-muted-foreground'
            )}>
            
              <option.icon className="size-3" aria-hidden />
              {option.width ? option.width : 'Full'}
            </button>
          )}
        </div>

        <span className="flex-1" />

        <Button
          variant="ghost"
          size="xs"
          aria-pressed={grid}
          onClick={() => setGrid(!grid)}
          className={cn('gap-1', grid && 'text-primary')}>
          
          <Grid3x3 className="size-3" aria-hidden />
          Grid
        </Button>
        <Button
          variant="ghost"
          size="xs"
          aria-pressed={light}
          onClick={() => setLight(!light)}
          className="gap-1">
          
          {light ? <Sun className="size-3" aria-hidden /> : <Moon className="size-3" aria-hidden />}
          {light ? 'Light' : 'Dark'}
        </Button>
        <div className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-1.5 py-0.5">
          {[0.75, 1, 1.25].map((z) =>
          <button
            key={z}
            type="button"
            onClick={() => setZoom(z)}
            aria-pressed={zoom === z}
            className={cn(
              'focus-ring num rounded px-1 text-2xs',
              zoom === z ? 'text-foreground' : 'text-muted-foreground'
            )}>
            
              {z * 100}%
            </button>
          )}
        </div>
      </div>

      <div className="scrollbar-slim min-h-0 flex-1 overflow-auto bg-base p-6">
        <div
          className={cn('mx-auto', light && 'light')}
          style={{ width: preset.width ? preset.width : '100%', maxWidth: '100%' }}>
          
          <div
            className={cn(
              'relative overflow-hidden rounded-2xl border border-[var(--border-subtle)] p-6',
              light ? 'bg-white text-[oklch(0.19_0.01_265)]' : 'bg-raised'
            )}
            style={{
              transform: `scale(${zoom})`,
              transformOrigin: 'top center',
              backgroundImage: grid ?
              'linear-gradient(to right, var(--border-subtle) 1px, transparent 1px), linear-gradient(to bottom, var(--border-subtle) 1px, transparent 1px)' :
              undefined,
              backgroundSize: grid ? '24px 24px' : undefined
            }}
            onMouseOver={(event) => {
              const target = (event.target as HTMLElement).closest('[data-tokens]');
              setHoveredTokens(target?.getAttribute('data-tokens') ?? null);
            }}
            onMouseLeave={() => setHoveredTokens(null)}>
            
            <div className="flex flex-col items-center gap-4">
              <DemoRenderer demo={selected.demo ?? 'card'} variant={variant} />
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] px-3 py-2">
        <SectionLabel>Token inspector</SectionLabel>
        {hoveredTokens ?
        <div className="flex flex-wrap gap-1">
            {hoveredTokens.split(',').map((token) =>
          <span
            key={token}
            className="rounded border border-[var(--border-subtle)] bg-raised px-1.5 py-[1px] font-mono text-2xs text-primary">
            
                {token.trim()}
              </span>
          )}
          </div> :

        <span className="text-2xs text-tertiary">
            Hover any element to see which design tokens it resolves through.
          </span>
        }
        <span className="flex-1" />
        <span className="num text-2xs text-tertiary">
          {selected.name} · {selected.tokensUsed.length} tokens declared in registry
        </span>
      </div>
    </div>);

}