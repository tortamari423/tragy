import { useState } from 'react';
import { AlertTriangle, CheckCircle2, KeyRound, Loader2, Plus, RefreshCw, ShieldAlert, Trash2, XCircle } from 'lucide-react';
import { cn } from '../../lib/cn';
import { catalogMeta, listModels, toModelInfo, upsertModels } from '../../engine/modelCatalog';
import { CLASS_META, MODEL_CLASSES } from '../../engine/modelClasses';
import { formatResetIn, quota } from '../../engine/quota';
import { formatCents, formatTokens } from '../../engine/format';
import { geminiAdapter } from '../../lib/ai/providers/gemini/adapter';
import { mockAdapter } from '../../lib/ai/providers/mock/adapter';
import { runContractSuite } from '../../lib/ai/contract';
import type { ContractSuiteResult } from '../../lib/ai/contract';
import { useQuota } from '../../state/useQuota';
import { Panel } from '../primitives/Panel';
import { SectionLabel } from '../primitives/Bits';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';

type ValidateState =
{status: 'idle';} |
{status: 'validating';} |
{status: 'ok';detail: string;models: number;source: string;} |
{status: 'error';detail: string;};

/**
 * Settings → Providers. V1 shows exactly ONE provider card. No disabled logos
 * for providers we do not support, no non-functional toggles.
 */
export function ProviderPanel() {
  const snapshot = useQuota();
  const [key, setKey] = useState('');
  const [validate, setValidate] = useState<ValidateState>({ status: 'idle' });
  const [suite, setSuite] = useState<Record<string, ContractSuiteResult | 'running'>>({});

  const models = listModels();

  async function handleValidate() {
    setValidate({ status: 'validating' });
    const result = await geminiAdapter.validateKey(key);
    if (!result.valid) {
      setValidate({ status: 'error', detail: result.detail });
      return;
    }
    geminiAdapter.setKey(key);
    const discovered = await geminiAdapter.listModels(key);
    upsertModels(
      discovered.map((m) => toModelInfo('gemini', m, 'discovered')),
      {
        source: 'discovered',
        fetchedAt: Date.now(),
        note: `${discovered.length} free-tier models discovered from models.list.`
      }
    );
    quota.addKey({ label: `AI Studio key ${snapshot.keys.length + 1}`, last4: result.last4 });
    setValidate({
      status: 'ok',
      detail: result.detail,
      models: discovered.length,
      source: catalogMeta.source
    });
    setKey('');
  }

  async function runSuite(id: 'gemini' | 'mock') {
    setSuite((prev) => ({ ...prev, [id]: 'running' }));
    const result = await runContractSuite(id === 'gemini' ? geminiAdapter : mockAdapter);
    setSuite((prev) => ({ ...prev, [id]: result }));
  }

  return (
    <>
      <Panel
        title="Google Gemini"
        description="Free tier via a Google AI Studio API key. No billing account required."
        actions={
        <span className="rounded-full border border-[var(--border-subtle)] bg-overlay px-2 py-0.5 text-2xs font-medium uppercase tracking-[0.08em] text-muted-foreground">
            Free tier
          </span>
        }>
        
        <div className="space-y-4">
          <div>
            <SectionLabel>API key</SectionLabel>
            <div className="mt-1 flex gap-2">
              <Input
                type="password"
                value={key}
                onChange={(event) => setKey(event.target.value)}
                placeholder="AIza…"
                aria-label="Google AI Studio API key"
                className="h-8 flex-1 text-xs" />
              
              <Button
                size="sm"
                onClick={handleValidate}
                disabled={!key.trim() || validate.status === 'validating'}>
                
                {validate.status === 'validating' ?
                <Loader2 className="size-3 animate-spin" aria-hidden /> :
                null}
                Validate
              </Button>
            </div>
            {validate.status === 'ok' &&
            <p className="mt-1.5 flex items-start gap-1.5 text-2xs text-success">
                <CheckCircle2 className="mt-[2px] size-3 shrink-0" aria-hidden />
                {validate.detail} {validate.models} free-tier models discovered ({validate.source}).
              </p>
            }
            {validate.status === 'error' &&
            <p className="mt-1.5 flex items-start gap-1.5 text-2xs text-danger">
                <XCircle className="mt-[2px] size-3 shrink-0" aria-hidden />
                {validate.detail}
              </p>
            }
            <p className="mt-1.5 text-2xs text-tertiary">
              Add more than one key to widen the daily budget — requests round-robin across the pool
              and exhausted keys cool down automatically.
            </p>
          </div>

          <div>
            <div className="flex items-baseline justify-between">
              <SectionLabel>Key pool</SectionLabel>
              <span className="num text-2xs text-tertiary">
                {snapshot.keys.length} {snapshot.keys.length === 1 ? 'key' : 'keys'}
              </span>
            </div>
            <ul className="mt-1.5 space-y-1.5">
              {snapshot.keys.map((k) =>
              <li
                key={k.id}
                className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5">
                
                  <KeyRound className="size-3 shrink-0 text-tertiary" aria-hidden />
                  <span className="truncate text-xs">
                    {k.label} <span className="text-tertiary">····{k.last4}</span>
                  </span>
                  <span className="num ml-auto shrink-0 text-2xs text-muted-foreground">
                    {k.cooldownUntil > Date.now() ?
                  `cooling down ${formatResetIn(k.cooldownUntil)}` :
                  `${k.rpdUsed}/${k.rpdLimit} requests today`}
                  </span>
                  <button
                  type="button"
                  onClick={() => quota.setKeyEnabled(k.id, !k.enabled)}
                  className="focus-ring rounded px-1 text-2xs text-muted-foreground hover:text-foreground">
                  
                    {k.enabled ? 'Disable' : 'Enable'}
                  </button>
                  <button
                  type="button"
                  onClick={() => quota.removeKey(k.id)}
                  aria-label={`Remove ${k.label}`}
                  className="focus-ring rounded p-0.5 text-muted-foreground hover:text-danger">
                  
                    <Trash2 className="size-3" aria-hidden />
                  </button>
                </li>
              )}
              {!snapshot.keys.length &&
              <li className="flex items-center gap-1.5 rounded-lg border border-dashed border-[var(--border-subtle)] px-2.5 py-2 text-2xs text-tertiary">
                  <Plus className="size-3" aria-hidden />
                  No keys yet — nothing can run until one validates.
                </li>
              }
            </ul>
          </div>

          <div>
            <div className="flex items-baseline justify-between">
              <SectionLabel>Discovered models</SectionLabel>
              <span className="text-2xs text-tertiary">{catalogMeta.note}</span>
            </div>
            <div className="mt-1.5 space-y-2">
              {MODEL_CLASSES.map((cls) => {
                const rows = models.filter((m) => m.modelClass === cls);
                if (!rows.length) return null;
                return (
                  <div key={cls}>
                    <p className="text-2xs font-medium" style={{ color: CLASS_META[cls].accent }}>
                      {CLASS_META[cls].token}
                      <span className="ml-1.5 font-normal text-tertiary">
                        {CLASS_META[cls].description}
                      </span>
                    </p>
                    <ul className="mt-1 space-y-1">
                      {rows.map((m) => {
                        const q = snapshot.models.find((x) => x.modelId === m.id);
                        return (
                          <li
                            key={m.id}
                            className="flex flex-wrap items-baseline gap-x-2 rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5">
                            
                            <span className="text-xs">{m.displayName}</span>
                            <span className="num text-2xs text-tertiary">
                              {formatTokens(m.contextWindow)} ctx · {m.limits.rpm} RPM ·{' '}
                              {m.limits.rpd} RPD
                            </span>
                            <span className="num ml-auto text-2xs text-muted-foreground">
                              {q ? `${Math.round(q.headroom * 100)}% headroom` : '—'} ·{' '}
                              {formatCents(0)}
                            </span>
                          </li>);

                      })}
                    </ul>
                  </div>);

              })}
            </div>
          </div>

          <div className="rounded-lg border border-[var(--warning)]/40 bg-[color-mix(in_oklab,var(--warning)_10%,transparent)] px-3 py-2.5">
            <p className="flex items-start gap-1.5 text-2xs">
              <ShieldAlert className="mt-[2px] size-3 shrink-0 text-warning" aria-hidden />
              <span>
                <strong className="font-medium">Free-tier data use.</strong> Google may use free-tier
                inputs and outputs to improve its products. Do not send anything you cannot share.
                Restrict what leaves the workspace with{' '}
                <em>Do not send project source to the provider</em> below.
              </span>
            </p>
          </div>

          <p className="text-2xs text-tertiary">
            V1 supports Google Gemini free tier only. Additional providers are planned.
          </p>
        </div>
      </Panel>

      <Panel
        title="Adapter contract suite"
        description="Every provider must pass the same neutral contract before it may enter the catalog."
        actions={
        <Button size="xs" variant="outline" onClick={() => runSuite('gemini')}>
            <RefreshCw className="size-3" aria-hidden />
            Run
          </Button>
        }>
        
        <div className="space-y-3">
          {(['gemini', 'mock'] as const).map((id) => {
            const result = suite[id];
            return (
              <div key={id} className="rounded-lg border border-[var(--border-subtle)] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium">
                    {id === 'gemini' ? 'GeminiAdapter' : 'MockAdapter'}
                    <span className="ml-1.5 font-normal text-2xs text-tertiary">
                      {id === 'gemini' ?
                      'the one shipped implementation' :
                      'extension-path proof — a folder and a catalog row'}
                    </span>
                  </p>
                  {result === 'running' ?
                  <Loader2 className="size-3 animate-spin text-primary" aria-hidden /> :
                  result ?
                  <span
                    className={cn(
                      'num text-2xs font-medium',
                      result.passed ? 'text-success' : 'text-danger'
                    )}>
                    
                      {result.cases.filter((c) => c.passed).length}/{result.cases.length} passing ·{' '}
                      {result.durationMs}ms
                    </span> :

                  <Button size="xs" variant="ghost" onClick={() => runSuite(id)}>
                      Run
                    </Button>
                  }
                </div>
                {result && result !== 'running' &&
                <ul className="mt-2 space-y-1">
                    {result.cases.map((c) =>
                  <li key={c.id} className="flex items-start gap-1.5">
                        {c.passed ?
                    <CheckCircle2 className="mt-[2px] size-3 shrink-0 text-success" aria-hidden /> :

                    <AlertTriangle className="mt-[2px] size-3 shrink-0 text-danger" aria-hidden />
                    }
                        <span className="text-2xs">
                          <span className="font-medium">{c.name}</span>
                          <span className="text-tertiary"> — {c.detail}</span>
                        </span>
                      </li>
                  )}
                  </ul>
                }
              </div>);

          })}
        </div>
      </Panel>
    </>);

}