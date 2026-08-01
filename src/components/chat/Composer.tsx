import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Cpu, Layers, Paperclip, ScanSearch, Send, Sparkles } from 'lucide-react';
import { cn } from '../../lib/cn';
import { MODE_META } from '../../engine/agents';
import { getModel, listModels } from '../../engine/modelCatalog';
import { CLASS_META, MODEL_CLASSES } from '../../engine/modelClasses';
import { useQuota } from '../../state/useQuota';
import { estimateBundleCost } from '../../engine/contextEngine';
import { formatCents, formatTokens } from '../../engine/format';
import { useActiveProject, useStudio } from '../../state/store';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Label } from '../ui/Label';
import { Switch } from '../ui/CSwitch';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/Popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/Select';
import { KeyHint, SectionLabel } from '../primitives/Bits';
import type { AgentId, Mode } from '../../engine/types';

const SLASH_COMMANDS: {cmd: string;description: string;}[] = [
{ cmd: '/clarify', description: 'Ask the agent to interrogate the request before spending' },
{ cmd: '/replan', description: 'Re-plan the current task from scratch' },
{ cmd: '/cheaper', description: 'Switch the workspace dial to Economy' },
{ cmd: '/explain', description: 'Explain the last output instead of changing it' },
{ cmd: '/accept', description: 'Accept every proposed file and commit to memory' },
{ cmd: '/revert', description: 'Reject every proposed file from the last run' }];


const PRIMARY_AGENT: Record<Mode, AgentId> = {
  text: 'promptIntelligence',
  component: 'component',
  web: 'design'
};

function OptionField({ label, children }: {label: string;children: ReactNode;}) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-2xs text-tertiary">{label}</span>
      {children}
    </label>);

}

export function Composer({
  draft,
  setDraft



}: {draft: string;setDraft: (value: string) => void;}) {
  const ui = useStudio((s) => s.ui);
  const selectMode = useStudio((s) => s.selectMode);
  const setComposerOption = useStudio((s) => s.setComposerOption);
  const send = useStudio((s) => s.send);
  const previewBundle = useStudio((s) => s.previewBundle);
  const components = useStudio((s) => s.components);
  const designPresets = useStudio((s) => s.designPresets);
  const skillPresets = useStudio((s) => s.skillPresets);
  const settings = useStudio((s) => s.settings);
  const setSettings = useStudio((s) => s.setSettings);
  const artifacts = useStudio((s) => s.artifacts);
  const acceptArtifact = useStudio((s) => s.acceptArtifact);
  const rejectArtifact = useStudio((s) => s.rejectArtifact);
  const commitStaged = useStudio((s) => s.commitStaged);
  const setUi = useStudio((s) => s.setUi);
  const applyDesignPreset = useStudio((s) => s.applyDesignPreset);
  const applySkillPreset = useStudio((s) => s.applySkillPreset);
  const project = useActiveProject();
  const quotaSnapshot = useQuota();

  const mode = ui.composerMode;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [showSlash, setShowSlash] = useState(false);

  useEffect(() => {
    if (mode) textareaRef.current?.focus();
  }, [mode]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, window.innerHeight * 0.4)}px`;
  }, [draft]);

  const accent = mode ? MODE_META[mode].accentVar : undefined;

  const bundle = useMemo(
    () => mode ? previewBundle(PRIMARY_AGENT[mode], draft || 'preview') : null,
    [draft, mode, previewBundle]
  );
  const overrideModel = mode ? settings.modelOverrides[PRIMARY_AGENT[mode]] : undefined;
  const estimateCents = bundle ?
  estimateBundleCost(bundle, overrideModel ?? 'claude-haiku-4.5', mode === 'text' ? 400 : 1200) :
  0;
  const fileCount = bundle?.items.filter((i) => i.kind === 'file' || i.kind === 'types').length ?? 0;

  const runSlash = (command: string) => {
    const activeTaskId = ui.activeTaskId;
    switch (command) {
      case '/cheaper':
        setSettings({ dial: 'economy' });
        setUi({ notice: 'Quality dial set to Economy — quality floors drop by one tier.' });
        break;
      case '/accept':{
          const proposed = artifacts.filter((a) => a.taskId === activeTaskId && a.status === 'proposed');
          proposed.forEach((a) => acceptArtifact(a.id));
          if (activeTaskId) commitStaged(activeTaskId);
          break;
        }
      case '/revert':{
          artifacts.
          filter((a) => a.taskId === activeTaskId && a.status === 'proposed').
          forEach((a) => rejectArtifact(a.id));
          setUi({ notice: 'Rejected every proposed file from the last run.' });
          break;
        }
      case '/clarify':
        setDraft('Ask me clarifying questions before you plan: ');
        break;
      case '/explain':
        setDraft('Explain the last output and the tradeoffs you made: ');
        break;
      case '/replan':
        setUi({ notice: 'Re-plan: send the request again to produce a fresh plan.' });
        break;
      default:
        break;
    }
    setShowSlash(false);
  };

  const submit = () => {
    const value = draft.trim();
    if (!value || !mode) return;
    if (value.startsWith('/')) {
      const command = SLASH_COMMANDS.find((c) => value.startsWith(c.cmd))?.cmd;
      if (command) {
        runSlash(command);
        if (command !== '/clarify' && command !== '/explain') setDraft('');
        return;
      }
    }
    setDraft('');
    void send(value);
  };

  return (
    <div className="shrink-0 px-4 pb-4">
      {/* mode chips — the gate */}
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        {(['text', 'component', 'web'] as Mode[]).map((m) => {
          const meta = MODE_META[m];
          const active = mode === m;
          return (
            <button
              key={m}
              type="button"
              aria-pressed={active}
              onClick={() => selectMode(active ? null : m)}
              className={cn(
                'focus-ring group flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-all duration-200 ease-entrance active:scale-[0.98]',
                active ? 'text-foreground' : 'border-[var(--border-subtle)] text-muted-foreground hover:bg-overlay'
              )}
              style={
              active ?
              {
                borderColor: `color-mix(in oklab, ${meta.accentVar} 60%, transparent)`,
                background: `color-mix(in oklab, ${meta.accentVar} 14%, transparent)`
              } :
              undefined
              }>
              
              <span
                className="size-1.5 rounded-full transition-colors duration-120"
                style={{ background: active ? meta.accentVar : 'var(--border-strong)' }}
                aria-hidden />
              
              {meta.label}
              <KeyHint className="ml-0.5">{meta.shortcut}</KeyHint>
            </button>);

        })}
        {!mode &&
        <span className="ml-1 flex items-center gap-1 text-2xs text-tertiary">
            <ArrowRight className="size-3" aria-hidden />
            pick one to unlock the composer
          </span>
        }
      </div>

      <div
        className="rounded-xl border bg-raised transition-colors duration-320 ease-entrance"
        style={{
          borderColor: accent ? `color-mix(in oklab, ${accent} 45%, transparent)` : 'var(--border-subtle)',
          boxShadow: accent ? `0 0 0 1px color-mix(in oklab, ${accent} 18%, transparent)` : undefined
        }}>
        
        {/* mode-specific options row */}
        <AnimatePresence initial={false}>
          {mode &&
          <motion.div
            key={mode}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32, duration: 0.32 }}
            className="overflow-hidden">
            
              <div className="flex flex-wrap items-end gap-3 border-b border-[var(--border-subtle)] px-3 py-2.5">
                {mode === 'text' &&
              <>
                    <div className="flex items-center gap-2">
                      <Switch
                    size="sm"
                    checked={Boolean(ui.composerOptions.useProjectContext)}
                    onCheckedChange={(v) => setComposerOption('useProjectContext', v)}
                    id="use-project-context" />
                  
                      <Label htmlFor="use-project-context" className="text-xs">
                        Use project context
                      </Label>
                    </div>
                    <p className="text-2xs text-tertiary">
                      Off means zero project code leaves the workspace — only the model sees your prompt.
                    </p>
                  </>
              }

                {mode === 'component' &&
              <>
                    <OptionField label="Framework">
                      <Select
                    value={ui.composerOptions.framework}
                    onValueChange={(v) => setComposerOption('framework', v)}>
                    
                        <SelectTrigger size="sm" className="w-[128px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {['React 19', 'React 18', 'Solid', 'Svelte'].map((v) =>
                      <SelectItem key={v} value={v}>
                              {v}
                            </SelectItem>
                      )}
                        </SelectContent>
                      </Select>
                    </OptionField>
                    <OptionField label="Styling">
                      <Select
                    value={ui.composerOptions.styling}
                    onValueChange={(v) => setComposerOption('styling', v)}>
                    
                        <SelectTrigger size="sm" className="w-[148px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {['Tailwind + tokens', 'CSS Modules', 'Vanilla Extract'].map((v) =>
                      <SelectItem key={v} value={v}>
                              {v}
                            </SelectItem>
                      )}
                        </SelectContent>
                      </Select>
                    </OptionField>
                    <OptionField label="Category">
                      <Select
                    value={ui.composerOptions.category}
                    onValueChange={(v) => setComposerOption('category', v)}>
                    
                        <SelectTrigger size="sm" className="w-[132px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {['Actions', 'Forms', 'Data display', 'Overlays', 'Feedback', 'Navigation', 'Layout'].map(
                        (v) =>
                        <SelectItem key={v} value={v}>
                                {v}
                              </SelectItem>

                      )}
                        </SelectContent>
                      </Select>
                    </OptionField>
                    <OptionField label="Extend existing">
                      <Select
                    value={ui.composerOptions.extendComponentId ?? 'none'}
                    onValueChange={(v) =>
                    setComposerOption('extendComponentId', v === 'none' ? undefined : v)
                    }>
                    
                        <SelectTrigger size="sm" className="w-[140px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Nothing — new</SelectItem>
                          {components.
                      filter((c) => c.projectId === project.id).
                      map((c) =>
                      <SelectItem key={c.id} value={c.id}>
                                {c.name}
                              </SelectItem>
                      )}
                        </SelectContent>
                      </Select>
                    </OptionField>
                    <OptionField label="A11y">
                      <Select
                    value={ui.composerOptions.a11y}
                    onValueChange={(v) => setComposerOption('a11y', v)}>
                    
                        <SelectTrigger size="sm" className="w-[92px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {['A', 'AA', 'AAA'].map((v) =>
                      <SelectItem key={v} value={v}>
                              WCAG {v}
                            </SelectItem>
                      )}
                        </SelectContent>
                      </Select>
                    </OptionField>
                  </>
              }

                {mode === 'web' &&
              <>
                    <OptionField label="Project type">
                      <Select
                    value={ui.composerOptions.projectType}
                    onValueChange={(v) => setComposerOption('projectType', v)}>
                    
                        <SelectTrigger size="sm" className="w-[124px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {['Dashboard', 'Marketing site', 'Admin console', 'Docs'].map((v) =>
                      <SelectItem key={v} value={v}>
                              {v}
                            </SelectItem>
                      )}
                        </SelectContent>
                      </Select>
                    </OptionField>
                    <OptionField label="Pages (comma separated)">
                      <Input
                    value={ui.composerOptions.pages ?? ''}
                    onChange={(event) => setComposerOption('pages', event.target.value)}
                    placeholder="Overview, Detail, Settings"
                    className="h-7 w-[188px] text-xs" />
                  
                    </OptionField>
                    <OptionField label="Design preset">
                      <Select value={project.designPresetId} onValueChange={applyDesignPreset}>
                        <SelectTrigger size="sm" className="w-[150px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {designPresets.map((p) =>
                      <SelectItem key={p.id} value={p.id}>
                              {p.name}
                            </SelectItem>
                      )}
                        </SelectContent>
                      </Select>
                    </OptionField>
                    <OptionField label="Skill preset">
                      <Select value={project.skillPresetId} onValueChange={applySkillPreset}>
                        <SelectTrigger size="sm" className="w-[144px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {skillPresets.map((p) =>
                      <SelectItem key={p.id} value={p.id}>
                              {p.name}
                            </SelectItem>
                      )}
                        </SelectContent>
                      </Select>
                    </OptionField>
                    <OptionField label="Depth">
                      <Select
                    value={ui.composerOptions.depth}
                    onValueChange={(v) => setComposerOption('depth', v as 'concept' | 'mvp' | 'production')}>
                    
                        <SelectTrigger size="sm" className="w-[112px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="concept">Concept</SelectItem>
                          <SelectItem value="mvp">MVP</SelectItem>
                          <SelectItem value="production">Production</SelectItem>
                        </SelectContent>
                      </Select>
                    </OptionField>
                  </>
              }
              </div>
            </motion.div>
          }
        </AnimatePresence>

        {/* slash command menu */}
        <AnimatePresence>
          {showSlash && draft.startsWith('/') &&
          <motion.ul
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.15 }}
            className="border-b border-[var(--border-subtle)] p-1">
            
              {SLASH_COMMANDS.filter((c) => c.cmd.startsWith(draft.split(' ')[0])).map((c) =>
            <li key={c.cmd}>
                  <button
                type="button"
                onClick={() => {
                  setDraft(c.cmd === '/clarify' || c.cmd === '/explain' ? '' : c.cmd);
                  runSlash(c.cmd);
                }}
                className="focus-ring flex w-full items-baseline gap-2 rounded-md px-2 py-1 text-left hover:bg-overlay">
                
                    <code className="font-mono text-xs text-primary">{c.cmd}</code>
                    <span className="text-2xs text-muted-foreground">{c.description}</span>
                  </button>
                </li>
            )}
            </motion.ul>
          }
        </AnimatePresence>

        <div className="px-3 pt-2.5">
          <textarea
            ref={textareaRef}
            value={draft}
            disabled={!mode}
            onChange={(event) => {
              setDraft(event.target.value);
              setShowSlash(event.target.value.startsWith('/'));
            }}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                event.preventDefault();
                submit();
              }
            }}
            rows={1}
            placeholder={mode ? 'Describe what you want. ⌘↵ to send.' : 'Select a mode to begin →'}
            aria-label="Prompt"
            className="scrollbar-slim max-h-[40vh] w-full resize-none bg-transparent text-base outline-none placeholder:text-tertiary disabled:cursor-not-allowed disabled:opacity-60" />
          
        </div>

        <div className="flex flex-wrap items-center gap-1.5 px-2.5 pb-2 pt-1.5">
          <Button variant="ghost" size="icon-sm" aria-label="Attach files" disabled={!mode}>
            <Paperclip className="size-3.5" aria-hidden />
          </Button>

          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="sm" disabled={!mode} className="gap-1.5 text-muted-foreground">
                <ScanSearch className="size-3.5" aria-hidden />
                <span className="num text-2xs">
                  {fileCount} files · {formatTokens(bundle?.totalTokens ?? 0)} tokens · ~
                  {formatCents(estimateCents, { precise: true })}
                </span>
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-[380px] p-0">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2">
                <SectionLabel>Context to be sent</SectionLabel>
                <button
                  type="button"
                  onClick={() => setUi({ inspectorSection: 'context' })}
                  className="focus-ring rounded text-2xs text-muted-foreground hover:text-foreground">
                  
                  Edit in Inspector
                </button>
              </div>
              <ul className="scrollbar-slim max-h-64 divide-y divide-[var(--border-subtle)] overflow-y-auto">
                {(bundle?.items ?? []).map((item) =>
                <li key={item.id} className="px-3 py-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-xs">{item.label}</span>
                      <span className="num shrink-0 text-2xs text-tertiary">
                        {formatTokens(item.tokens)}
                      </span>
                    </div>
                    <p className="truncate text-2xs text-tertiary">{item.reasonDetail}</p>
                  </li>
                )}
              </ul>
              {bundle && bundle.dropped.length > 0 &&
              <p className="border-t border-[var(--border-subtle)] px-3 py-2 text-2xs text-warning">
                  {bundle.dropped.length} item(s) dropped or degraded to fit the{' '}
                  {formatTokens(bundle.budget)} budget.
                </p>
              }
            </PopoverContent>
          </Popover>

          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="sm" disabled={!mode} className="gap-1.5 text-muted-foreground">
                <Cpu className="size-3.5" aria-hidden />
                <span className="text-2xs">
                  {overrideModel ? getModel(overrideModel).displayName : 'Router decides'}
                </span>
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-[300px] p-1.5">
              <SectionLabel className="px-1.5 py-1">Override model for this mode</SectionLabel>
              <button
                type="button"
                onClick={() => {
                  if (!mode) return;
                  const next = { ...settings.modelOverrides };
                  delete next[PRIMARY_AGENT[mode]];
                  setSettings({ modelOverrides: next });
                }}
                className="focus-ring flex w-full items-center justify-between rounded-md px-1.5 py-1 text-xs hover:bg-overlay">
                
                Let the router decide
                {!overrideModel && <Sparkles className="size-3 text-primary" aria-hidden />}
              </button>
              {MODEL_CLASSES.map((cls) => {
                const rows = listModels().filter((m) => m.modelClass === cls);
                if (!rows.length) return null;
                return (
                  <div key={cls} className="mt-1">
                    <p
                      className="px-1.5 text-2xs font-medium"
                      style={{ color: CLASS_META[cls].accent }}>
                      
                      {CLASS_META[cls].token}
                    </p>
                    {rows.map((model) => {
                      const headroom = quotaSnapshot.models.find((x) => x.modelId === model.id);
                      return (
                        <button
                          key={model.id}
                          type="button"
                          onClick={() => {
                            if (!mode) return;
                            setSettings({
                              modelOverrides: {
                                ...settings.modelOverrides,
                                [PRIMARY_AGENT[mode]]: model.id
                              }
                            });
                          }}
                          className={cn(
                            'focus-ring flex w-full items-center justify-between gap-2 rounded-md px-1.5 py-1 text-xs hover:bg-overlay',
                            overrideModel === model.id && 'bg-overlay'
                          )}>
                          
                          <span className="truncate">{model.displayName}</span>
                          <span className="num shrink-0 text-2xs text-tertiary">
                            {headroom ? `${Math.round(headroom.headroom * 100)}% quota` : 'free'}
                          </span>
                        </button>);

                    })}
                  </div>);

              })}
              <p className="mt-1.5 px-1.5 text-2xs text-tertiary">
                Free Gemini models only. Headroom is today's remaining requests.
              </p>
            </PopoverContent>
          </Popover>

          <span className="flex-1" />

          {mode &&
          <span className="hidden items-center gap-1 text-2xs text-tertiary sm:flex">
              <Layers className="size-3" aria-hidden />
              {MODE_META[mode].description}
            </span>
          }

          <Button size="sm" disabled={!mode || !draft.trim() || ui.running} onClick={submit} className="gap-1.5">
            <Send className="size-3.5" aria-hidden />
            Send
            <KeyHint className="border-transparent bg-transparent text-primary-foreground/70">⌘↵</KeyHint>
          </Button>
        </div>
      </div>
    </div>);

}