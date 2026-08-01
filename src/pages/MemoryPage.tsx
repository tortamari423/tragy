import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { cn } from '../lib/cn';
import { estimateTokens, formatTokens, hash, relativeTime } from '../engine/format';
import { useActiveProject, useStudio } from '../state/store';
import { SectionLabel, StatRow } from '../components/primitives/Bits';
import { Panel } from '../components/primitives/Panel';
import { Button } from '../components/ui/Button';
import type { MemoryKind } from '../engine/types';

const KINDS: {kind: MemoryKind;label: string;hint: string;}[] = [
{ kind: 'project', label: 'project.md', hint: 'goal, users, features, non-goals' },
{ kind: 'design', label: 'design.md', hint: 'tokens, generated from the design preset' },
{ kind: 'skill', label: 'skill.md', hint: 'MUST / MUST NOT engineering rules' },
{ kind: 'architecture', label: 'architecture.md', hint: 'auto-maintained by Integration' }];


export function MemoryPage() {
  const project = useActiveProject();
  const memory = useStudio((s) => s.memory[project.id] ?? []);
  const saveMemoryDoc = useStudio((s) => s.saveMemoryDoc);
  const [kind, setKind] = useState<MemoryKind>('project');
  const doc = memory.find((d) => d.kind === kind);
  const [draft, setDraft] = useState(doc?.content ?? '');

  useEffect(() => {
    setDraft(doc?.content ?? '');
  }, [doc?.content, kind]);

  const dirty = draft !== (doc?.content ?? '');

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5">
        <div>
          <h1 className="text-sm font-semibold tracking-tight">Project memory · {project.name}</h1>
          <p className="text-2xs text-muted-foreground">
            Saving bumps memory_version and invalidates every cached response for this project.
          </p>
        </div>
        <span className="flex-1" />
        <span className="num text-2xs text-tertiary">memory_version v{project.memoryVersion}</span>
        <Button size="sm" disabled={!dirty} onClick={() => saveMemoryDoc(kind, draft)} className="gap-1.5">
          <Save className="size-3.5" aria-hidden />
          Save {KINDS.find((k) => k.kind === kind)?.label}
        </Button>
      </header>

      <div className="flex min-h-0 flex-1">
        <div className="w-[240px] shrink-0 border-r border-[var(--border-subtle)] p-2">
          {KINDS.map((item) => {
            const target = memory.find((d) => d.kind === item.kind);
            return (
              <button
                key={item.kind}
                type="button"
                onClick={() => setKind(item.kind)}
                className={cn(
                  'focus-ring mb-0.5 flex w-full flex-col gap-0.5 rounded-lg px-2.5 py-2 text-left transition-colors duration-120',
                  kind === item.kind ? 'bg-overlay' : 'hover:bg-overlay/50'
                )}>
                
                <span className="font-mono text-xs">{item.label}</span>
                <span className="text-2xs text-tertiary">{item.hint}</span>
                <span className="num text-2xs text-tertiary">
                  v{target?.version ?? 1} · {formatTokens(target?.tokenCount ?? 0)} tok
                </span>
              </button>);

          })}

          <Panel className="mt-3" title="Doc integrity">
            <StatRow label="Hash" value={<span className="font-mono">{hash(draft)}</span>} />
            <StatRow label="Tokens" value={formatTokens(estimateTokens(draft))} />
            <StatRow
              label="Updated"
              value={doc ? relativeTime(doc.updatedAt) : '—'} />
            
            <StatRow label="Tier A brief" value="≤600 tok, cached" />
          </Panel>
        </div>

        <div className="flex min-w-0 flex-1 flex-col p-3">
          <SectionLabel>Editor</SectionLabel>
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            spellCheck={false}
            aria-label={`${kind}.md content`}
            className="scrollbar-slim mt-1.5 min-h-0 flex-1 resize-none rounded-xl border border-[var(--border-subtle)] bg-raised p-3 font-mono text-2xs leading-5 outline-none focus-visible:ring-2 focus-visible:ring-ring" />
          
          {dirty &&
          <p className="mt-2 text-2xs text-warning">
              Unsaved changes — agents still receive v{doc?.version ?? 1} until you save.
            </p>
          }
        </div>
      </div>
    </div>);

}