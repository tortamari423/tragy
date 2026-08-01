import { useCallback, useEffect, useMemo } from 'react';
import { Keyboard, ShieldQuestion } from 'lucide-react';
import { LabPage } from '../../components/lab/LabShell';
import { GateStrip, KappaBadge, MetricTile } from '../../components/lab/LabBits';
import { Panel } from '../../components/primitives/Panel';
import { EmptyState } from '../../components/primitives/EmptyState';
import { KeyHint, SectionLabel } from '../../components/primitives/Bits';
import { Button } from '../../components/ui/Button';
import {
  completedRuns,
  deriveJudgements,
  deriveRuns,
  judgeHumanKappa,
  summarize } from
'../../engine/lab/simulate';
import { cohensKappa, formatPct } from '../../engine/lab/stats';
import { useLab } from '../../state/labStore';
import type { Annotation, LabRun } from '../../engine/lab/types';

const VOTES: {verdict: Annotation['verdict'];label: string;key: string;}[] = [
{ verdict: 'a', label: 'A is better', key: 'A' },
{ verdict: 'b', label: 'B is better', key: 'B' },
{ verdict: 'tie', label: 'Tie', key: 'T' },
{ verdict: 'both_bad', label: 'Both bad', key: 'X' }];


export function LabReviewPage() {
  const experiments = useLab((s) => s.experiments);
  const items = useLab((s) => s.items);
  const annotations = useLab((s) => s.annotations);
  const ui = useLab((s) => s.ui);
  const setLabUi = useLab((s) => s.setLabUi);
  const annotate = useLab((s) => s.annotate);

  const experiment = experiments.find((e) => e.id === ui.activeExperimentId) ?? experiments[0];
  const experimentItems = useMemo(
    () => items.filter((i) => i.datasetId === experiment?.datasetId),
    [items, experiment?.datasetId]
  );

  const { queue, runById, kappa } = useMemo(() => {
    if (!experiment)
    return { queue: [], runById: new Map<string, LabRun>(), kappa: { kappa: 0, n: 0 } };
    const all = deriveRuns(experiment, experimentItems);
    const done = completedRuns(experiment, all);
    const summaries = summarize(experiment, done);
    const judgements = deriveJudgements(experiment, summaries, 120);
    const map = new Map(done.map((r) => [r.id, r]));
    const labelled = new Set(annotations.map((a) => `${a.runAId}|${a.runBId}`));
    return {
      queue: judgements.filter((j) => !labelled.has(`${j.runAId}|${j.runBId}`)),
      runById: map,
      kappa: judgeHumanKappa(judgements, annotations)
    };
  }, [experiment, experimentItems, annotations]);

  const current = queue[ui.reviewIndex % Math.max(1, queue.length)];
  const runA = current ? runById.get(current.runAId) : undefined;
  const runB = current ? runById.get(current.runBId) : undefined;

  /* inter-annotator agreement across the labels we already have */
  const interAnnotator = useMemo(() => {
    const pairs = annotations.
    filter((a) => a.annotator !== 'you').
    map((a) => ({ judge: a.judgeVerdict, human: a.verdict === 'both_bad' ? 'tie' : a.verdict }));
    return cohensKappa(pairs);
  }, [annotations]);

  const vote = useCallback(
    (verdict: Annotation['verdict']) => {
      if (!current) return;
      annotate(current.runAId, current.runBId, verdict, current.winner);
    },
    [annotate, current]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA'].includes(target.tagName)) return;
      const key = e.key.toLowerCase();
      if (key === 'a') vote('a');else
      if (key === 'b') vote('b');else
      if (key === 't') vote('tie');else
      if (key === 'x') vote('both_bad');else
      if (key === 'arrowright') setLabUi({ reviewIndex: ui.reviewIndex + 1 });else
      if (key === 'arrowleft') setLabUi({ reviewIndex: Math.max(0, ui.reviewIndex - 1) });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [vote, setLabUi, ui.reviewIndex]);

  const mine = annotations.filter((a) => a.annotator === 'you').length;

  return (
    <LabPage
      title="Blind review"
      description="Two outputs, provenance hidden, keyboard-first. Every label you give is appended to the judge calibration set — this is the ground truth every offline score is measured against."
      actions={
      <span className="flex items-center gap-1.5 text-2xs text-muted-foreground">
          <Keyboard className="size-3.5" aria-hidden />
          <KeyHint>A</KeyHint>
          <KeyHint>B</KeyHint>
          <KeyHint>T</KeyHint>
          <KeyHint>X</KeyHint>
        </span>
      }>
      
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile label="Queue remaining" value={queue.length} hint="unlabelled pairs" />
        <MetricTile label="Labels by you" value={mine} hint="this session" />
        <MetricTile
          label="Judge–human κ"
          value={kappa.kappa.toFixed(2)}
          tone={kappa.kappa >= 0.6 ? 'success' : 'danger'}
          hint={`n=${kappa.n}`} />
        
        <MetricTile
          label="Inter-annotator κ"
          value={interAnnotator.toFixed(2)}
          hint="agreement between reviewers"
          tone={interAnnotator >= 0.6 ? 'success' : 'warning'} />
        
      </div>

      {!current || !runA || !runB ?
      <EmptyState
        icon={ShieldQuestion}
        title="Queue is clear"
        description="Every pair in this experiment has a human label. Run another experiment to generate more." /> :


      <>
          <Panel
          title="Which output is better?"
          description="Model, provider and cost are hidden. Judge only what is on screen, against the rubric."
          actions={
          <span className="num text-2xs text-tertiary">
                pair {ui.reviewIndex % queue.length + 1} of {queue.length}
              </span>
          }>
          
            <div className="grid gap-3 md:grid-cols-2">
              {[
            { label: 'A', run: runA },
            { label: 'B', run: runB }].
            map(({ label, run }) =>
            <div key={label} className="min-w-0 rounded-lg border border-[var(--border-subtle)] bg-overlay p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-sm font-semibold">{label}</span>
                    <span className="num text-2xs text-tertiary">
                      {run.tokensOut} tokens out · {Math.round(run.latencyMs)}ms
                    </span>
                  </div>
                  <pre className="scrollbar-slim max-h-[320px] overflow-auto rounded border border-[var(--border-subtle)] bg-base p-2.5 font-mono text-2xs leading-relaxed">
                    <code>{run.output}</code>
                  </pre>
                  <div className="mt-2">
                    <SectionLabel className="mb-1">Deterministic gates</SectionLabel>
                    <GateStrip gates={run.gates} compact />
                  </div>
                </div>
            )}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
              {VOTES.map((v) =>
            <Button key={v.verdict} variant="outline" size="sm" onClick={() => vote(v.verdict)}>
                  <KeyHint className="mr-1.5">{v.key}</KeyHint>
                  {v.label}
                </Button>
            )}
              <Button
              variant="ghost"
              size="sm"
              className="ml-auto"
              onClick={() => setLabUi({ reviewIndex: ui.reviewIndex + 1 })}>
              
                Skip →
              </Button>
            </div>
          </Panel>

          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <Panel title="Judge calibration set" description="Your labels are what makes the judge trustworthy.">
              <KappaBadge kappa={kappa.kappa} threshold={0.6} n={kappa.n} />
              <p className="mt-2.5 text-2xs text-muted-foreground">
                Below κ 0.60 the judge is unusable and the Results page blocks trusting its scores. Deterministic
                gates keep working regardless — they are free and they do not have opinions.
              </p>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
                <div
                className="h-full rounded-full transition-[width] duration-320 ease-entrance"
                style={{
                  width: `${Math.min(100, Math.max(0, kappa.kappa) * 100)}%`,
                  background: kappa.kappa >= 0.6 ? 'var(--success)' : 'var(--danger)'
                }} />
              
              </div>
            </Panel>

            <Panel title="Recent labels" description="Where humans disagreed with the judge." bodyClassName="p-0">
              <ul className="scrollbar-slim max-h-[260px] divide-y divide-[var(--border-subtle)] overflow-y-auto">
                {annotations.
              slice().
              reverse().
              slice(0, 20).
              map((a) => {
                const agrees = (a.verdict === 'both_bad' ? 'tie' : a.verdict) === a.judgeVerdict;
                return (
                  <li key={a.id} className="flex items-center justify-between gap-3 px-3.5 py-2">
                        <span className="min-w-0 truncate text-2xs text-muted-foreground">
                          {a.annotator} voted <span className="font-medium">{a.verdict}</span>, judge said{' '}
                          <span className="font-medium">{a.judgeVerdict}</span>
                        </span>
                        <span
                      className="num shrink-0 text-2xs"
                      style={{ color: agrees ? 'var(--success)' : 'var(--danger)' }}>
                      
                          {agrees ? 'agree' : 'disagree'}
                        </span>
                      </li>);

              })}
              </ul>
              <p className="num border-t border-[var(--border-subtle)] px-3.5 py-2 text-2xs text-tertiary">
                {formatPct(
                annotations.filter((a) => (a.verdict === 'both_bad' ? 'tie' : a.verdict) === a.judgeVerdict).
                length / (annotations.length || 1),
                1
              )}{' '}
                raw agreement across {annotations.length} labels
              </p>
            </Panel>
          </div>
        </>
      }
    </LabPage>);

}