import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileCode2,
  FileJson,
  FileText,
  GitCommitHorizontal,
  X } from
'lucide-react';
import { cn } from '../../lib/cn';
import { AGENTS } from '../../engine/agents';
import { useStudio } from '../../state/store';
import { EmptyState } from '../primitives/EmptyState';
import { SectionLabel } from '../primitives/Bits';
import { Button } from '../ui/Button';
import { CodeBlock, DiffBlock } from './CodeViewer';
import type { Artifact } from '../../engine/types';

function iconFor(artifact: Artifact) {
  if (artifact.language === 'json') return FileJson;
  if (artifact.language === 'md') return FileText;
  return FileCode2;
}

export function CodeTab() {
  const artifacts = useStudio((s) => s.artifacts);
  const ui = useStudio((s) => s.ui);
  const setUi = useStudio((s) => s.setUi);
  const acceptArtifact = useStudio((s) => s.acceptArtifact);
  const rejectArtifact = useStudio((s) => s.rejectArtifact);
  const commitStaged = useStudio((s) => s.commitStaged);
  const [view, setView] = useState<'source' | 'diff'>('diff');
  const [copied, setCopied] = useState(false);

  const scoped = useMemo(
    () => artifacts.filter((a) => ui.activeTaskId ? a.taskId === ui.activeTaskId : true),
    [artifacts, ui.activeTaskId]
  );

  const selected =
  scoped.find((a) => a.id === ui.selectedArtifactId) ?? scoped[scoped.length - 1] ?? null;

  const grouped = useMemo(() => {
    const map = new Map<string, Artifact[]>();
    for (const artifact of scoped) {
      const folder = artifact.path.split('/').slice(0, -1).join('/') || 'root';
      map.set(folder, [...(map.get(folder) ?? []), artifact]);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [scoped]);

  const proposed = scoped.filter((a) => a.status === 'proposed');
  const accepted = scoped.filter((a) => a.status === 'accepted');

  const download = async () => {
    const bundle = accepted.length ? accepted : scoped;
    const content = bundle.
    map((a) => `/* ---------- ${a.path} ---------- */\n${a.content}`).
    join('\n\n');
    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'studio-artifacts.txt';
    link.click();
    URL.revokeObjectURL(url);
    setUi({ notice: `Exported ${bundle.length} files as a single bundle.` });
  };

  if (scoped.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <EmptyState
          icon={FileCode2}
          title="No generated files yet"
          description="Component Studio and Web Design Studio propose files here as reviewable diffs. Accept them individually, then commit once to project memory."
          action={
          <Button size="sm" variant="outline" onClick={() => setUi({ activeTab: 'chat' })}>
              Run a task
            </Button>
          } />
        
      </div>);

  }

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex w-[250px] shrink-0 flex-col border-r border-[var(--border-subtle)]">
        <div className="flex h-8 items-center justify-between px-3">
          <SectionLabel>Files</SectionLabel>
          <span className="num text-2xs text-tertiary">{scoped.length}</span>
        </div>
        <div className="scrollbar-slim min-h-0 flex-1 overflow-y-auto pb-3">
          {grouped.map(([folder, items]) =>
          <div key={folder} className="mb-1">
              <p className="truncate px-3 py-1 font-mono text-2xs text-tertiary">{folder}/</p>
              {items.map((artifact) => {
              const Icon = iconFor(artifact);
              const active = selected?.id === artifact.id;
              return (
                <button
                  key={artifact.id}
                  type="button"
                  onClick={() => setUi({ selectedArtifactId: artifact.id })}
                  className={cn(
                    'focus-ring flex w-full items-center gap-1.5 px-3 py-1 text-left transition-colors duration-120',
                    active ? 'bg-overlay' : 'hover:bg-overlay/50'
                  )}>
                  
                    <Icon className="size-3 shrink-0 text-tertiary" aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-2xs">
                      {artifact.path.split('/').pop()}
                    </span>
                    <span
                    className={cn(
                      'size-1.5 shrink-0 rounded-full',
                      artifact.status === 'accepted' ?
                      'bg-success' :
                      artifact.status === 'rejected' ?
                      'bg-danger' :
                      'bg-warning'
                    )}
                    aria-label={artifact.status} />
                  
                  </button>);

            })}
            </div>
          )}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        {selected &&
        <>
            <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] px-3 py-2">
              <code className="truncate font-mono text-xs">{selected.path}</code>
              <span className="rounded border border-[var(--border-subtle)] px-1.5 text-2xs text-tertiary">
                v{selected.version} · {AGENTS[selected.agent].name}
              </span>
              <span
              className={cn(
                'rounded px-1.5 text-2xs',
                selected.status === 'accepted' ?
                'bg-success/15 text-success' :
                selected.status === 'rejected' ?
                'bg-danger/15 text-danger' :
                'bg-warning/15 text-warning'
              )}>
              
                {selected.status}
              </span>
              <span className="flex-1" />
              {selected.previousContent &&
            <div className="flex items-center gap-0.5 rounded-lg border border-[var(--border-subtle)] p-0.5">
                  {(['diff', 'source'] as const).map((option) =>
              <button
                key={option}
                type="button"
                onClick={() => setView(option)}
                aria-pressed={view === option}
                className={cn(
                  'focus-ring rounded-md px-2 py-0.5 text-2xs capitalize transition-colors duration-120',
                  view === option ? 'bg-overlay text-foreground' : 'text-muted-foreground'
                )}>
                
                      {option}
                    </button>
              )}
                </div>
            }
              <Button
              variant="ghost"
              size="xs"
              className="gap-1"
              onClick={async () => {
                await navigator.clipboard.writeText(selected.content);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}>
              
                {copied ? <Check className="size-3" aria-hidden /> : <Copy className="size-3" aria-hidden />}
                Copy
              </Button>
              <Button
              variant="outline"
              size="xs"
              className="gap-1"
              disabled={selected.status === 'rejected'}
              onClick={() => rejectArtifact(selected.id)}>
              
                <X className="size-3" aria-hidden />
                Reject
              </Button>
              <Button
              size="xs"
              className="gap-1"
              disabled={selected.status === 'accepted'}
              onClick={() => acceptArtifact(selected.id)}>
              
                <Check className="size-3" aria-hidden />
                Accept
              </Button>
            </div>

            {selected.registryConflict &&
          <div className="flex items-start gap-2 border-b border-[var(--warning)]/30 bg-warning/5 px-3 py-2">
                <AlertTriangle className="mt-[2px] size-3 shrink-0 text-warning" aria-hidden />
                <p className="text-2xs text-muted-foreground">
                  <span className="text-warning">Registry conflict resolved: </span>
                  {selected.registryConflict}
                </p>
              </div>
          }

            <div className="scrollbar-slim min-h-0 flex-1 overflow-auto bg-base">
              {view === 'diff' && selected.previousContent ?
            <DiffBlock
              before={selected.previousContent}
              after={selected.content}
              language={selected.language} /> :


            <div className="py-2">
                  <CodeBlock code={selected.content} language={selected.language} />
                </div>
            }
            </div>
          </>
        }

        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] px-3 py-2">
          <span className="num text-2xs text-muted-foreground">
            {accepted.length} accepted · {proposed.length} pending review
          </span>
          <span className="flex-1" />
          <Button variant="ghost" size="xs" className="gap-1" onClick={() => void download()}>
            <Download className="size-3" aria-hidden />
            Export bundle
          </Button>
          <Button
            size="xs"
            className="gap-1"
            disabled={accepted.length === 0 || !ui.activeTaskId}
            onClick={() => ui.activeTaskId && commitStaged(ui.activeTaskId)}>
            
            <GitCommitHorizontal className="size-3" aria-hidden />
            Commit {accepted.length || ''} to memory
          </Button>
        </div>
      </div>
    </div>);

}