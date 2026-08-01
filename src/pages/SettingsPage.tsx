import { Lock } from 'lucide-react';
import { cn } from '../lib/cn';
import { formatCents } from '../engine/format';
import { formatResetIn } from '../engine/quota';
import { useStudio } from '../state/store';
import { useQuota } from '../state/useQuota';
import { Panel } from '../components/primitives/Panel';
import { SectionLabel, StatRow } from '../components/primitives/Bits';
import { ProviderPanel } from '../components/settings/ProviderPanel';
import { Input } from '../components/ui/Input';
import { Slider } from '../components/ui/Slider';
import { Switch } from '../components/ui/CSwitch';
import type { QualityDial } from '../engine/types';

const DIALS: {id: QualityDial;label: string;hint: string;}[] = [
{ id: 'economy', label: 'Economy', hint: 'Floors drop a step — class:fast wins wherever it can.' },
{ id: 'balanced', label: 'Balanced', hint: 'Agent class assignments as configured. Escalates on QA failure.' },
{ id: 'maximum', label: 'Maximum Quality', hint: 'Floors rise a step — more class:reasoning, less headroom.' }];


export function SettingsPage() {
  const settings = useStudio((s) => s.settings);
  const setSettings = useStudio((s) => s.setSettings);
  const cacheStats = useStudio((s) => s.cacheStats);
  const snapshot = useQuota();

  return (
    <div className="scrollbar-slim flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[880px] px-6 py-6">
        <header className="mb-5">
          <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Quota guards, routing posture, privacy and the provider key.
          </p>
        </header>

        <div className="space-y-3">
          <Panel title="Quality dial" description="Shifts every agent's capability class and quality floor at once.">
            <div className="grid gap-2 sm:grid-cols-3">
              {DIALS.map((dial) =>
              <button
                key={dial.id}
                type="button"
                aria-pressed={settings.dial === dial.id}
                onClick={() => setSettings({ dial: dial.id })}
                className={cn(
                  'focus-ring rounded-lg border px-3 py-2.5 text-left transition-colors duration-120',
                  settings.dial === dial.id ?
                  'border-primary bg-primary/10' :
                  'border-[var(--border-subtle)] hover:bg-overlay'
                )}>
                
                  <span className="block text-sm font-medium">{dial.label}</span>
                  <span className="mt-0.5 block text-2xs text-muted-foreground">{dial.hint}</span>
                </button>
              )}
            </div>
          </Panel>

          <Panel
            title="Quota guards"
            description="Dollars are not the constraint on a free tier — requests per minute and per day are.">
            
            <div className="space-y-4">
              <div>
                <div className="flex items-baseline justify-between">
                  <SectionLabel>Pre-flight approval threshold</SectionLabel>
                  <span className="num text-xs">
                    {settings.approveThresholdRequests} requests
                  </span>
                </div>
                <Slider
                  value={[settings.approveThresholdRequests]}
                  min={1}
                  max={30}
                  step={1}
                  onValueChange={([value]) => setSettings({ approveThresholdRequests: value })}
                  className="mt-2" />
                
                <p className="mt-1 text-2xs text-tertiary">
                  Runs projected to spend more than this show an Approve / Cancel dialog before any
                  request leaves.
                </p>
              </div>

              <label className="block">
                <SectionLabel>Daily request guard</SectionLabel>
                <Input
                  type="number"
                  value={settings.dailyRequestGuard}
                  onChange={(event) =>
                  setSettings({ dailyRequestGuard: Math.max(1, Number(event.target.value)) })
                  }
                  className="mt-1 w-[140px]"
                  aria-label="Daily request guard" />
                
                <p className="mt-1 text-2xs text-tertiary">
                  Soft ceiling below the provider's hard limit. {snapshot.requestsUsedToday} of{' '}
                  {snapshot.requestsUsedToday + snapshot.requestsRemainingToday} free requests used
                  today · resets in {formatResetIn(snapshot.resetAt)}.
                </p>
              </label>

              <div>
                <div className="flex items-baseline justify-between">
                  <SectionLabel>Simulation speed</SectionLabel>
                  <span className="num text-xs">{settings.speed.toFixed(1)}×</span>
                </div>
                <Slider
                  value={[settings.speed * 10]}
                  min={5}
                  max={80}
                  step={5}
                  onValueChange={([value]) => setSettings({ speed: value / 10 })}
                  className="mt-2" />
                
                <p className="mt-1 text-2xs text-tertiary">
                  Streaming is paced against each model's real average latency, divided by this factor.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <Switch
                  size="sm"
                  id="sound"
                  checked={settings.sound}
                  onCheckedChange={(checked) => setSettings({ sound: checked })} />
                
                <label htmlFor="sound" className="text-xs text-muted-foreground">
                  Confirmation tick when a run completes (off by default)
                </label>
              </div>

              <StatRow label="Monetary spend this month" value={`${formatCents(0)} · FREE`} />
            </div>
          </Panel>

          <ProviderPanel />

          <Panel title="Privacy" description="What the free tier is allowed to see.">
            <div className="space-y-3">
              <div className="flex items-start gap-2">
                <Switch
                  size="sm"
                  id="no-source"
                  checked={!settings.sendProjectSource}
                  onCheckedChange={(checked) => setSettings({ sendProjectSource: !checked })} />
                
                <label htmlFor="no-source" className="text-xs">
                  Do not send project source to the provider
                  <span className="mt-0.5 block text-2xs text-muted-foreground">
                    Context is restricted to file summaries, the component registry and memory docs.
                    Raw source never leaves the workspace. Code-writing agents get less to work with,
                    so expect more clarification rounds.
                  </span>
                </label>
              </div>
              <p className="flex items-start gap-1.5 text-2xs text-tertiary">
                <Lock className="mt-[2px] size-3 shrink-0" aria-hidden />
                Free-tier inputs may be used by Google for model improvement.{' '}
                {settings.privacyAcknowledgedAt ?
                `Acknowledged ${new Date(settings.privacyAcknowledgedAt).toLocaleDateString()}.` :
                'Not yet acknowledged.'}
              </p>
            </div>
          </Panel>

          <Panel title="Cache" description="Content hash plus a semantic near-miss layer — the cheapest request is the one never sent.">
            <StatRow label="Hits this session" value={cacheStats.hits} />
            <StatRow label="Requests never sent" value={snapshot.requestsSavedByCache} />
            <StatRow label="Tokens never re-sent" value={cacheStats.tokensSaved} />
            <StatRow label="Money saved" value={`${formatCents(0)} — the tier is free; quota is what's saved`} />
            <StatRow label="Semantic threshold" value="cosine ≥ 0.96" />
            <StatRow label="Invalidated by" value="memory_version bump" />
          </Panel>
        </div>
      </div>
    </div>);

}