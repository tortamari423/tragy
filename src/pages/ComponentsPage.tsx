import { useMemo, useState } from 'react';
import { Blocks } from 'lucide-react';
import { cn } from '../lib/cn';
import { formatTokens, relativeTime } from '../engine/format';
import { useActiveProject, useStudio } from '../state/store';
import { EmptyState } from '../components/primitives/EmptyState';
import { SectionLabel } from '../components/primitives/Bits';
import { Input } from '../components/ui/Input';
import { Button } from '../components/ui/Button';
import { DemoRenderer } from '../components/preview/DemoRenderer';

export function ComponentsPage() {
  const project = useActiveProject();
  const components = useStudio((s) => s.components);
  const setUi = useStudio((s) => s.setUi);
  const selectMode = useStudio((s) => s.selectMode);
  const [query, setQuery] = useState('');
  const scoped = components.filter((c) => c.projectId === project.id);
  const [selectedId, setSelectedId] = useState(scoped[0]?.id ?? '');

  const filtered = useMemo(
    () =>
    scoped.filter((c) =>
    `${c.name} ${c.category} ${c.description}`.toLowerCase().includes(query.toLowerCase())
    ),
    [query, scoped]
  );
  const selected = scoped.find((c) => c.id === selectedId) ?? filtered[0];

  if (scoped.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <EmptyState
          icon={Blocks}
          title="Registry is empty"
          description="The registry is how the studio avoids rebuilding what already exists. Generate a component and it lands here automatically."
          action={
          <Button
            size="sm"
            onClick={() => {
              selectMode('component');
              setUi({ activeTab: 'chat' });
            }}>
            
              Open Component Studio
            </Button>
          } />
        
      </div>);

  }

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex w-[300px] shrink-0 flex-col border-r border-[var(--border-subtle)]">
        <div className="p-3">
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`Search ${scoped.length} components`}
            className="h-8"
            aria-label="Search components" />
          
        </div>
        <div className="scrollbar-slim min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {filtered.map((component) =>
          <button
            key={component.id}
            type="button"
            onClick={() => setSelectedId(component.id)}
            className={cn(
              'focus-ring mb-0.5 flex w-full flex-col gap-0.5 rounded-lg px-2.5 py-2 text-left transition-colors duration-120',
              selected?.id === component.id ? 'bg-overlay' : 'hover:bg-overlay/50'
            )}>
            
              <span className="flex items-center gap-2">
                <span className="text-sm">{component.name}</span>
                {component.origin === 'generated' &&
              <span className="rounded bg-primary/15 px-1 text-2xs text-primary">generated</span>
              }
              </span>
              <span className="truncate text-2xs text-tertiary">{component.category}</span>
            </button>
          )}
        </div>
      </div>

      {selected &&
      <div className="scrollbar-slim min-h-0 flex-1 overflow-y-auto p-5">
          <header className="mb-4">
            <h1 className="text-xl font-semibold tracking-tight">{selected.name}</h1>
            <p className="mt-1 max-w-[62ch] text-sm text-muted-foreground">{selected.description}</p>
            <p className="mt-1.5 font-mono text-2xs text-tertiary">{selected.path}</p>
          </header>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-raised p-5">
            <DemoRenderer demo={selected.demo ?? 'card'} variant={selected.variants[0] ?? 'default'} />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div>
              <SectionLabel>Props</SectionLabel>
              <table className="mt-1.5 w-full text-left">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)]">
                    {['Prop', 'Type', 'Required'].map((head) =>
                  <th key={head} scope="col" className="py-1.5 text-2xs uppercase tracking-[0.08em] text-tertiary">
                        {head}
                      </th>
                  )}
                  </tr>
                </thead>
                <tbody>
                  {selected.props.map((prop) =>
                <tr key={prop.name} className="border-b border-[var(--border-subtle)] last:border-0">
                      <td className="py-1.5 font-mono text-2xs">{prop.name}</td>
                      <td className="py-1.5 font-mono text-2xs text-muted-foreground">{prop.type}</td>
                      <td className="py-1.5 text-2xs text-tertiary">{prop.required ? 'yes' : 'no'}</td>
                    </tr>
                )}
                </tbody>
              </table>
            </div>

            <div className="space-y-3">
              <div>
                <SectionLabel>Variants</SectionLabel>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {selected.variants.map((variant) =>
                <span
                  key={variant}
                  className="rounded-full border border-[var(--border-subtle)] px-2 py-[2px] text-2xs text-muted-foreground">
                  
                      {variant}
                    </span>
                )}
                </div>
              </div>
              <div>
                <SectionLabel>Design tokens used</SectionLabel>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {selected.tokensUsed.map((token) =>
                <span
                  key={token}
                  className="rounded border border-[var(--border-subtle)] px-1.5 py-[1px] font-mono text-2xs text-primary">
                  
                      {token}
                    </span>
                )}
                </div>
              </div>
              <div>
                <SectionLabel>Meta</SectionLabel>
                <p className="mt-1.5 text-2xs text-muted-foreground">
                  {formatTokens(selected.tokens)} tokens when included in context ·{' '}
                  {selected.dependencies.join(', ')} · added {relativeTime(selected.createdAt)}
                </p>
              </div>
            </div>
          </div>
        </div>
      }
    </div>);

}