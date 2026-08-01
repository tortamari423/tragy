import { useMemo, useState } from 'react';
import { Download, Lock, Plus, Trash2, Upload, Wand2 } from 'lucide-react';
import { Bar, BarChart, Cell, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { LabPage } from '../../components/lab/LabShell';
import { MetricTile } from '../../components/lab/LabBits';
import { Panel } from '../../components/primitives/Panel';
import { EmptyState } from '../../components/primitives/EmptyState';
import { SectionLabel } from '../../components/primitives/Bits';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Textarea } from '../../components/ui/Textarea';
import { Label } from '../../components/ui/Label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue } from
'../../components/ui/Select';
import { AGENTS } from '../../engine/agents';
import { useLab } from '../../state/labStore';
import type { DatasetItem } from '../../engine/lab/types';

const KIND_COLOR: Record<string, string> = {
  golden: 'var(--success)',
  regression: 'var(--chart-2)',
  adversarial: 'var(--danger)',
  live_sample: 'var(--warning)',
  synthetic: 'var(--text-tertiary)'
};

export function LabDatasetsPage() {
  const datasets = useLab((s) => s.datasets);
  const items = useLab((s) => s.items);
  const traces = useLab((s) => s.traces);
  const ui = useLab((s) => s.ui);
  const setLabUi = useLab((s) => s.setLabUi);
  const addDatasetItem = useLab((s) => s.addDatasetItem);
  const removeDatasetItem = useLab((s) => s.removeDatasetItem);
  const updateDatasetItem = useLab((s) => s.updateDatasetItem);
  const captureTrace = useLab((s) => s.captureTrace);
  const notify = useLab((s) => s.notify);

  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<DatasetItem | null>(null);
  const [showCapture, setShowCapture] = useState(false);

  const dataset = datasets.find((d) => d.id === ui.activeDatasetId) ?? datasets[0];
  const datasetItems = useMemo(
    () => items.filter((i) => i.datasetId === dataset?.id),
    [items, dataset?.id]
  );

  const tags = useMemo(
    () => Array.from(new Set(datasetItems.flatMap((i) => i.tags))).sort(),
    [datasetItems]
  );

  const filtered = datasetItems.filter(
    (i) =>
    (!tagFilter || i.tags.includes(tagFilter)) && (
    !query || i.input.toLowerCase().includes(query.toLowerCase()))
  );

  const distribution = [1, 2, 3, 4, 5].map((d) => ({
    difficulty: `L${d}`,
    count: datasetItems.filter((i) => i.difficulty === d).length
  }));

  const rejectedTraces = traces.filter((t) => t.verdict === 'rejected' || t.verdict === 'reverted').slice(0, 12);

  const exportJsonl = () => {
    notify(`Exported ${datasetItems.length} items as JSONL.`);
  };

  if (!dataset) {
    return (
      <LabPage title="Datasets" description="Golden sets are the most valuable asset in the Lab.">
        <EmptyState icon={Wand2} title="No datasets yet" description="Create a starter golden set to begin." />
      </LabPage>);

  }

  return (
    <LabPage
      title="Datasets"
      description="The golden set is the most valuable thing in the Lab. Every live task that went wrong belongs in here — that is how the harness gets sharper without spending anything."
      actions={
      <>
          <Button variant="outline" size="sm" onClick={() => setShowCapture((v) => !v)}>
            <Upload className="mr-1.5 size-3.5" aria-hidden />
            Capture from live
          </Button>
          <Button variant="outline" size="sm" onClick={exportJsonl}>
            <Download className="mr-1.5 size-3.5" aria-hidden />
            Export JSONL
          </Button>
          <Button
          size="sm"
          onClick={() => {
            const id = addDatasetItem({
              datasetId: dataset.id,
              input: 'New item',
              contextBundle: '',
              expected: null,
              tags: [],
              difficulty: 3,
              source: 'authored',
              isFrozen: false
            });
            const created = useLab.getState().items.find((i) => i.id === id) ?? null;
            setEditing(created);
          }}>
          
            <Plus className="mr-1.5 size-3.5" aria-hidden />
            Add item
          </Button>
        </>
      }>
      
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile label="Items in set" value={datasetItems.length} hint={dataset.kind.replace('_', ' ')} />
        <MetricTile
          label="Frozen"
          value={datasetItems.filter((i) => i.isFrozen).length}
          hint="immutable — safe for regression" />
        
        <MetricTile
          label="From live traces"
          value={datasetItems.filter((i) => i.source === 'live_capture').length}
          hint="PII scrubbed on capture" />
        
        <MetricTile
          label="With expectations"
          value={datasetItems.filter((i) => i.expected).length}
          hint="assertable without a judge" />
        
      </div>

      <div className="grid gap-3 lg:grid-cols-[260px_1fr]">
        <div className="space-y-3">
          <Panel title="Datasets" bodyClassName="p-0">
            <ul className="divide-y divide-[var(--border-subtle)]">
              {datasets.map((d) =>
              <li key={d.id}>
                  <button
                  type="button"
                  onClick={() => setLabUi({ activeDatasetId: d.id })}
                  className={
                  'focus-ring w-full px-3.5 py-2.5 text-left transition-colors duration-120 hover:bg-overlay/60 ' + (
                  d.id === dataset.id ? 'bg-overlay' : '')
                  }>
                  
                    <span className="flex items-center gap-2">
                      <span
                      className="size-1.5 shrink-0 rounded-full"
                      style={{ background: KIND_COLOR[d.kind] }}
                      aria-hidden />
                    
                      <span className="truncate text-xs font-medium">{d.name}</span>
                    </span>
                    <span className="num mt-0.5 block text-2xs text-tertiary">
                      {items.filter((i) => i.datasetId === d.id).length} items · {AGENTS[d.agentId].name}
                    </span>
                  </button>
                </li>
              )}
            </ul>
          </Panel>

          <Panel title="Difficulty distribution" description="A set skewed to easy items proves nothing.">
            <div className="h-[120px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={distribution} margin={{ top: 4, right: 0, bottom: 0, left: -28 }}>
                  <XAxis
                    dataKey="difficulty"
                    tick={{ fontSize: 10, fill: 'var(--text-tertiary)' }}
                    axisLine={false}
                    tickLine={false} />
                  
                  <YAxis tick={{ fontSize: 10, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} />
                  <Bar dataKey="count" radius={[3, 3, 0, 0]}>
                    {distribution.map((entry, i) =>
                    <Cell key={entry.difficulty} fill={i >= 3 ? 'var(--warning)' : 'var(--primary)'} />
                    )}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          {showCapture &&
          <Panel title="Capture from live traces" description="Rejected and reverted production runs, PII scrubbed.">
              <ul className="space-y-1.5">
                {rejectedTraces.map((t) =>
              <li key={t.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-2xs text-muted-foreground">
                      {AGENTS[t.agentId].name} · L{t.complexity} · {t.verdict}
                    </span>
                    <Button
                  variant="outline"
                  size="xs"
                  disabled={t.sampledForDataset}
                  onClick={() => captureTrace(t.id, dataset.id)}>
                  
                      {t.sampledForDataset ? 'Captured' : 'Capture'}
                    </Button>
                  </li>
              )}
              </ul>
            </Panel>
          }
        </div>

        <div className="min-w-0 space-y-3">
          <Panel
            title={dataset.name}
            description={dataset.description}
            actions={
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter items…"
              className="h-7 w-[180px] text-xs"
              aria-label="Filter items" />

            }
            bodyClassName="p-0">
            
            <div className="flex flex-wrap gap-1.5 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
              <Button
                variant={tagFilter === null ? 'secondary' : 'outline'}
                size="xs"
                onClick={() => setTagFilter(null)}>
                
                all
              </Button>
              {tags.map((tag) =>
              <Button
                key={tag}
                variant={tagFilter === tag ? 'secondary' : 'outline'}
                size="xs"
                onClick={() => setTagFilter(tag === tagFilter ? null : tag)}>
                
                  {tag}
                </Button>
              )}
            </div>

            <div className="scrollbar-slim max-h-[560px] overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-raised">
                  <tr className="border-b border-[var(--border-subtle)] text-2xs uppercase tracking-[0.06em] text-tertiary">
                    <th scope="col" className="px-3.5 py-2 font-medium">Input</th>
                    <th scope="col" className="px-2 py-2 font-medium">Tags</th>
                    <th scope="col" className="px-2 py-2 text-center font-medium">Diff</th>
                    <th scope="col" className="px-2 py-2 font-medium">Source</th>
                    <th scope="col" className="px-3.5 py-2 text-right font-medium">—</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.slice(0, 120).map((item) =>
                  <tr
                    key={item.id}
                    className="border-b border-[var(--border-subtle)] last:border-0 hover:bg-overlay/40">
                    
                      <td className="px-3.5 py-2">
                        <button
                        type="button"
                        className="focus-ring text-left hover:underline"
                        onClick={() => setEditing(item)}>
                        
                          {item.input}
                        </button>
                        {item.expected &&
                      <p className="mt-0.5 text-2xs text-tertiary">expects: {item.expected}</p>
                      }
                      </td>
                      <td className="px-2 py-2">
                        <span className="flex flex-wrap gap-1">
                          {item.tags.map((t) =>
                        <span
                          key={t}
                          className="rounded border border-[var(--border-subtle)] px-1 text-2xs text-tertiary">
                          
                              {t}
                            </span>
                        )}
                        </span>
                      </td>
                      <td className="num px-2 py-2 text-center tabular-nums">{item.difficulty}</td>
                      <td className="px-2 py-2 text-2xs text-muted-foreground">{item.source.replace('_', ' ')}</td>
                      <td className="px-3.5 py-2 text-right">
                        {item.isFrozen ?
                      <Lock className="ml-auto size-3 text-tertiary" aria-label="Frozen" /> :

                      <Button
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => removeDatasetItem(item.id)}
                        aria-label="Delete item">
                        
                            <Trash2 className="size-3" aria-hidden />
                          </Button>
                      }
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              {filtered.length > 120 &&
              <p className="num px-3.5 py-2 text-2xs text-tertiary">
                  Showing 120 of {filtered.length} — refine the filter.
                </p>
              }
            </div>
          </Panel>

          {editing &&
          <Panel
            title="Edit item"
            actions={
            <Button variant="ghost" size="xs" onClick={() => setEditing(null)}>
                  Close
                </Button>
            }>
            
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <Label className="text-2xs">Input</Label>
                  <Textarea
                  className="mt-1 w-full text-xs"
                  rows={4}
                  value={editing.input}
                  onChange={(e) => {
                    updateDatasetItem(editing.id, { input: e.target.value });
                    setEditing({ ...editing, input: e.target.value });
                  }} />
                
                </div>
                <div>
                  <Label className="text-2xs">Expected behaviour</Label>
                  <Textarea
                  className="mt-1 w-full text-xs"
                  rows={4}
                  value={editing.expected ?? ''}
                  placeholder="Assertable expectation — checked without a judge model."
                  onChange={(e) => {
                    const value = e.target.value || null;
                    updateDatasetItem(editing.id, { expected: value });
                    setEditing({ ...editing, expected: value });
                  }} />
                
                </div>
                <div>
                  <SectionLabel>Difficulty</SectionLabel>
                  <Select
                  value={String(editing.difficulty)}
                  onValueChange={(v) => {
                    const d = Number(v) as DatasetItem['difficulty'];
                    updateDatasetItem(editing.id, { difficulty: d });
                    setEditing({ ...editing, difficulty: d });
                  }}>
                  
                    <SelectTrigger size="sm" className="mt-1 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {[1, 2, 3, 4, 5].map((d) =>
                    <SelectItem key={d} value={String(d)}>
                          Level {d}
                        </SelectItem>
                    )}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <SectionLabel>Context bundle</SectionLabel>
                  <p className="num mt-1 font-mono text-2xs text-muted-foreground">
                    {editing.contextBundle || '—'}
                  </p>
                </div>
              </div>
            </Panel>
          }
        </div>
      </div>
    </LabPage>);

}