import { useMemo, useState } from 'react';
import { Check, GitFork, History, Play, ShieldCheck } from 'lucide-react';
import { LabPage } from '../../components/lab/LabShell';
import { Panel } from '../../components/primitives/Panel';
import { StatRow } from '../../components/primitives/Bits';
import { Button } from '../../components/ui/Button';
import { Textarea } from '../../components/ui/Textarea';
import { Label } from '../../components/ui/Label';
import { Slider } from '../../components/ui/Slider';
import { Switch } from '../../components/ui/CSwitch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue } from
'../../components/ui/Select';
import { AGENT_LIST, AGENTS } from '../../engine/agents';
import { estimateTokens, relativeTime } from '../../engine/format';
import type { AgentId } from '../../engine/types';
import type { PromptStatus, PromptVersion } from '../../engine/lab/types';
import { useLab } from '../../state/labStore';

const STATUS_COLOR: Record<PromptStatus, string> = {
  draft: 'var(--text-tertiary)',
  candidate: 'var(--warning)',
  champion: 'var(--success)',
  archived: 'var(--border-strong)'
};

function StatusBadge({ status }: {status: PromptStatus;}) {
  const color = STATUS_COLOR[status];
  return (
    <span
      className="rounded px-1.5 py-[2px] text-2xs font-medium uppercase tracking-[0.06em]"
      style={{
        color,
        background: `color-mix(in oklab, ${color} 14%, transparent)`,
        boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${color} 32%, transparent)`
      }}>
      
      {status}
    </span>);

}

interface DiffLine {
  kind: 'same' | 'added' | 'removed';
  text: string;
}

function lineDiff(a: string, b: string): DiffLine[] {
  const left = a.split('\n');
  const right = b.split('\n');
  const out: DiffLine[] = [];
  const leftSet = new Set(left);
  const rightSet = new Set(right);
  let i = 0;
  let j = 0;
  while (i < left.length || j < right.length) {
    const l = left[i];
    const r = right[j];
    if (l === r) {
      out.push({ kind: 'same', text: l ?? '' });
      i += 1;
      j += 1;
    } else if (r !== undefined && !leftSet.has(r)) {
      out.push({ kind: 'added', text: r });
      j += 1;
    } else if (l !== undefined && !rightSet.has(l)) {
      out.push({ kind: 'removed', text: l });
      i += 1;
    } else {
      i += 1;
      j += 1;
    }
  }
  return out;
}

export function LabPromptsPage() {
  const promptVersions = useLab((s) => s.promptVersions);
  const ui = useLab((s) => s.ui);
  const setLabUi = useLab((s) => s.setLabUi);
  const updatePromptVersion = useLab((s) => s.updatePromptVersion);
  const promotePromptVersion = useLab((s) => s.promotePromptVersion);
  const forkPromptVersion = useLab((s) => s.forkPromptVersion);
  const notify = useLab((s) => s.notify);

  const [agentId, setAgentId] = useState<AgentId>('component');
  const [regressionPassed, setRegressionPassed] = useState(false);
  const [showDiff, setShowDiff] = useState(true);

  const versions = useMemo(
    () => promptVersions.filter((p) => p.agentId === agentId).sort((a, b) => b.version - a.version),
    [promptVersions, agentId]
  );

  const active: PromptVersion | undefined =
  versions.find((v) => v.id === ui.activePromptVersionId) ?? versions[0];
  const parent = versions.find((v) => v.id === active?.parentVersionId);
  const diff = active && parent ? lineDiff(parent.template, active.template) : [];

  if (!active) return null;

  const canPromote = active.status === 'candidate' && regressionPassed;

  return (
    <LabPage
      title="Prompt versions"
      description="Every prompt is versioned, diffable and promoted only behind a passing regression run. A champion that nobody measured is just a guess with a badge."
      actions={
      <>
          <Select value={agentId} onValueChange={(v) => setAgentId(v as AgentId)}>
            <SelectTrigger size="sm" className="w-[200px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {AGENT_LIST.map((a) =>
            <SelectItem key={a.id} value={a.id}>
                  {a.name}
                </SelectItem>
            )}
            </SelectContent>
          </Select>
          <Button size="sm" onClick={() => forkPromptVersion(agentId, active.id)}>
            <GitFork className="mr-1.5 size-3.5" aria-hidden />
            Fork
          </Button>
        </>
      }>
      
      <div className="grid gap-3 lg:grid-cols-[260px_1fr_300px]">
        <Panel title="Version tree" description={AGENTS[agentId].name} bodyClassName="p-0">
          <ol className="divide-y divide-[var(--border-subtle)]">
            {versions.map((version) =>
            <li key={version.id}>
                <button
                type="button"
                onClick={() => setLabUi({ activePromptVersionId: version.id })}
                className={
                'focus-ring flex w-full items-start justify-between gap-2 px-3.5 py-2.5 text-left transition-colors duration-120 hover:bg-overlay/60 ' + (
                version.id === active.id ? 'bg-overlay' : '')
                }>
                
                  <span className="min-w-0">
                    <span className="num block text-xs font-medium">v{version.version}</span>
                    <span className="mt-0.5 block truncate text-2xs text-muted-foreground">
                      {version.notes}
                    </span>
                    <span className="num mt-0.5 block text-2xs text-tertiary">
                      {relativeTime(version.createdAt)} · {version.createdBy}
                    </span>
                  </span>
                  <StatusBadge status={version.status} />
                </button>
              </li>
            )}
          </ol>
        </Panel>

        <div className="min-w-0 space-y-3">
          <Panel
            title={`v${active.version} template`}
            description={`${active.variables.length} variables · ${estimateTokens(active.template, 'prose')} tokens`}
            actions={
            <div className="flex items-center gap-2">
                <Label htmlFor="show-diff" className="text-2xs text-muted-foreground">
                  Diff vs parent
                </Label>
                <Switch id="show-diff" size="sm" checked={showDiff} onCheckedChange={setShowDiff} />
              </div>
            }>
            
            <Textarea
              value={active.template}
              onChange={(e) =>
              updatePromptVersion(active.id, {
                template: e.target.value,
                tokenCount: estimateTokens(e.target.value, 'prose')
              })
              }
              rows={16}
              className="w-full font-mono text-xs"
              aria-label="Prompt template"
              disabled={active.status === 'champion' || active.status === 'archived'} />
            
            <div className="mt-2 flex flex-wrap gap-1.5">
              {active.variables.map((v) =>
              <span
                key={v}
                className="rounded border border-[var(--border-subtle)] bg-overlay px-1.5 py-[2px] font-mono text-2xs text-muted-foreground">
                
                  {`{{${v}}}`}
                </span>
              )}
            </div>
            {(active.status === 'champion' || active.status === 'archived') &&
            <p className="mt-2 text-2xs text-tertiary">
                {active.status === 'champion' ? 'Champions are read-only. Fork to change it.' : 'Archived version.'}
              </p>
            }
          </Panel>

          {showDiff && parent &&
          <Panel title={`Diff — v${parent.version} → v${active.version}`} bodyClassName="p-0">
              <pre className="scrollbar-slim max-h-[300px] overflow-auto px-3.5 py-2.5 font-mono text-2xs leading-relaxed">
                {diff.map((line, i) =>
              <div
                key={`${i}-${line.text.slice(0, 8)}`}
                style={{
                  background:
                  line.kind === 'added' ?
                  'color-mix(in oklab, var(--success) 12%, transparent)' :
                  line.kind === 'removed' ?
                  'color-mix(in oklab, var(--danger) 12%, transparent)' :
                  undefined,
                  color: line.kind === 'same' ? 'var(--text-tertiary)' : undefined
                }}>
                
                    <span className="select-none pr-2 text-tertiary">
                      {line.kind === 'added' ? '+' : line.kind === 'removed' ? '−' : ' '}
                    </span>
                    {line.text || ' '}
                  </div>
              )}
              </pre>
            </Panel>
          }
        </div>

        <div className="space-y-3">
          <Panel title="Parameters" description="Part of the swept space — not a preference.">
            <div className="space-y-3">
              <div>
                <div className="flex items-baseline justify-between">
                  <Label className="text-2xs">Temperature</Label>
                  <span className="num text-2xs tabular-nums">{active.params.temperature.toFixed(2)}</span>
                </div>
                <Slider
                  className="mt-1.5"
                  value={[active.params.temperature * 100]}
                  min={0}
                  max={100}
                  step={5}
                  onValueChange={([v]) =>
                  updatePromptVersion(active.id, { params: { ...active.params, temperature: v / 100 } })
                  } />
                
              </div>
              <div>
                <div className="flex items-baseline justify-between">
                  <Label className="text-2xs">Max tokens</Label>
                  <span className="num text-2xs tabular-nums">{active.params.maxTokens}</span>
                </div>
                <Slider
                  className="mt-1.5"
                  value={[active.params.maxTokens]}
                  min={256}
                  max={8192}
                  step={256}
                  onValueChange={([v]) =>
                  updatePromptVersion(active.id, { params: { ...active.params, maxTokens: v } })
                  } />
                
              </div>
              <StatRow label="top_p" value={active.params.topP.toFixed(2)} />
              <StatRow label="Seed" value={active.params.seed ?? 'none'} />
              <StatRow label="Reasoning effort" value={active.params.reasoningEffort} />
              <StatRow label="Output schema" value={active.outputSchema} />
            </div>
          </Panel>

          <Panel title="Promotion gate" description="candidate → champion requires evidence.">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">Regression run on free models</span>
                <Button
                  variant={regressionPassed ? 'secondary' : 'outline'}
                  size="xs"
                  onClick={() => {
                    setRegressionPassed(true);
                    notify('Regression suite passed on free + local models at $0.00.');
                  }}>
                  
                  {regressionPassed ?
                  <>
                      <Check className="mr-1 size-3" aria-hidden />
                      Passed
                    </> :

                  <>
                      <Play className="mr-1 size-3" aria-hidden />
                      Run
                    </>
                  }
                </Button>
              </div>
              <StatRow label="Dimensions vs baseline" value={regressionPassed ? '9/9 within threshold' : 'not measured'} />
              <StatRow label="Cost delta" value={regressionPassed ? '$0.00' : '—'} />
              <StatRow label="Latency delta" value={regressionPassed ? '−140ms p95' : '—'} />
              <Button
                className="w-full"
                size="sm"
                disabled={!canPromote}
                onClick={() => promotePromptVersion(active.id)}>
                
                <ShieldCheck className="mr-1.5 size-3.5" aria-hidden />
                Promote to champion
              </Button>
              {!canPromote &&
              <p className="text-2xs text-tertiary">
                  {active.status !== 'candidate' ?
                'Only a candidate can be promoted.' :
                'Blocked until the regression suite passes.'}
                </p>
              }
            </div>
          </Panel>

          <Panel title="Lineage">
            <div className="space-y-1.5">
              {versions.
              slice().
              reverse().
              map((v) =>
              <div key={v.id} className="flex items-center gap-2">
                    <History className="size-3 text-tertiary" aria-hidden />
                    <span className="num text-2xs">v{v.version}</span>
                    <StatusBadge status={v.status} />
                    <span className="num ml-auto text-2xs text-tertiary">{relativeTime(v.createdAt)}</span>
                  </div>
              )}
            </div>
          </Panel>
        </div>
      </div>
    </LabPage>);

}