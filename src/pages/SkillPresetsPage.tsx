import { useMemo, useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import { cn } from '../lib/cn';
import { skillPresetToMarkdown } from '../engine/presets';
import { uid } from '../engine/format';
import { useActiveProject, useStudio } from '../state/store';
import { SectionLabel } from '../components/primitives/Bits';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/Select';
import { Switch } from '../components/ui/CSwitch';
import type { SkillPreset } from '../engine/types';

export function SkillPresetsPage() {
  const presets = useStudio((s) => s.skillPresets);
  const saveSkillPreset = useStudio((s) => s.saveSkillPreset);
  const applySkillPreset = useStudio((s) => s.applySkillPreset);
  const setUi = useStudio((s) => s.setUi);
  const project = useActiveProject();

  const [selectedId, setSelectedId] = useState(project.skillPresetId);
  const base = presets.find((p) => p.id === selectedId) ?? presets[0];
  const [draft, setDraft] = useState<SkillPreset>(base);
  const [newRule, setNewRule] = useState('');
  const [newRuleKind, setNewRuleKind] = useState<'must' | 'mustNot'>('must');

  useMemo(() => {
    setDraft(base);
    return null;
  }, [base]);

  const md = skillPresetToMarkdown(draft);

  return (
    <div className="scrollbar-slim flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1180px] px-6 py-6">
        <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Skill Presets</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Skill presets generate skill.md — the MUST / MUST NOT contract Programming, Integration and
              Quality Review all enforce.
            </p>
          </div>
          <Button
            size="sm"
            className="gap-1.5"
            onClick={() => {
              const saved: SkillPreset = draft.isBuiltin ?
              { ...draft, id: uid('sp'), name: `${draft.name} (custom)`, isBuiltin: false } :
              draft;
              saveSkillPreset(saved);
              applySkillPreset(saved.id);
              setSelectedId(saved.id);
              setUi({ notice: `${saved.name} saved and set as the project default.` });
            }}>
            
            <Check className="size-3.5" aria-hidden />
            Save & set default
          </Button>
        </header>

        <div className="mb-4 flex flex-wrap gap-1.5">
          {presets.map((preset) =>
          <button
            key={preset.id}
            type="button"
            onClick={() => setSelectedId(preset.id)}
            className={cn(
              'focus-ring rounded-lg border px-2.5 py-1.5 text-xs transition-colors duration-120',
              preset.id === selectedId ?
              'border-primary bg-primary/10' :
              'border-[var(--border-subtle)] hover:bg-overlay'
            )}>
            
              {preset.name}
              {project.skillPresetId === preset.id &&
            <span className="ml-1.5 rounded bg-overlay px-1 text-2xs text-tertiary">default</span>
            }
            </button>
          )}
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-raised p-3.5">
            <label className="block">
              <SectionLabel>Preset name</SectionLabel>
              <Input
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                className="mt-1" />
              
            </label>

            <div className="grid gap-2 sm:grid-cols-2">
              {(
              [
              ['framework', ['React 19 + Vite', 'Next.js 15 App Router', 'Remix']],
              ['styling', ['Tailwind CSS v4', 'Tailwind CSS v3', 'CSS Modules']],
              ['uiLibrary', ['shadcn/ui', 'shadcn/ui + Radix', 'Headless UI', 'None']],
              ['architecture', ['Feature-first modules', 'Layered (ui/domain/data)', 'Route groups']]] as
              const).
              map(([key, options]) =>
              <label key={key} className="block">
                  <SectionLabel>{key}</SectionLabel>
                  <Select
                  value={String(draft.config[key])}
                  onValueChange={(value) =>
                  setDraft({ ...draft, config: { ...draft.config, [key]: value } })
                  }>
                  
                    <SelectTrigger size="sm" className="mt-1 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {[...new Set([String(draft.config[key]), ...options])].map((option) =>
                    <SelectItem key={option} value={option}>
                          {option}
                        </SelectItem>
                    )}
                    </SelectContent>
                  </Select>
                </label>
              )}
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              <label className="block">
                <SectionLabel>TypeScript</SectionLabel>
                <Select
                  value={draft.config.typescript}
                  onValueChange={(value) =>
                  setDraft({ ...draft, config: { ...draft.config, typescript: value as 'strict' | 'loose' } })
                  }>
                  
                  <SelectTrigger size="sm" className="mt-1 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="strict">strict</SelectItem>
                    <SelectItem value="loose">loose</SelectItem>
                  </SelectContent>
                </Select>
              </label>
              <label className="block">
                <SectionLabel>A11y</SectionLabel>
                <Select
                  value={draft.config.a11y}
                  onValueChange={(value) =>
                  setDraft({ ...draft, config: { ...draft.config, a11y: value as 'A' | 'AA' | 'AAA' } })
                  }>
                  
                  <SelectTrigger size="sm" className="mt-1 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {['A', 'AA', 'AAA'].map((level) =>
                    <SelectItem key={level} value={level}>
                        WCAG {level}
                      </SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </label>
              <div>
                <SectionLabel>SEO / metadata</SectionLabel>
                <div className="mt-2 flex items-center gap-2">
                  <Switch
                    size="sm"
                    checked={draft.config.seo}
                    onCheckedChange={(checked) =>
                    setDraft({ ...draft, config: { ...draft.config, seo: checked } })
                    }
                    id="seo-required" />
                  
                  <label htmlFor="seo-required" className="text-xs text-muted-foreground">
                    Required
                  </label>
                </div>
              </div>
            </div>

            <div>
              <SectionLabel>Rules</SectionLabel>
              <ul className="mt-1.5 space-y-1">
                {draft.config.rules.map((rule) =>
                <li
                  key={rule.id}
                  className="flex items-start gap-2 rounded-lg border border-[var(--border-subtle)] px-2 py-1.5">
                  
                    <span
                    className={cn(
                      'mt-[1px] shrink-0 rounded px-1 text-2xs',
                      rule.kind === 'must' ? 'bg-success/15 text-success' : 'bg-danger/15 text-danger'
                    )}>
                    
                      {rule.kind === 'must' ? 'MUST' : 'MUST NOT'}
                    </span>
                    <span className="min-w-0 flex-1 text-2xs">{rule.text}</span>
                    <button
                    type="button"
                    aria-label={`Remove rule: ${rule.text}`}
                    onClick={() =>
                    setDraft({
                      ...draft,
                      config: {
                        ...draft.config,
                        rules: draft.config.rules.filter((r) => r.id !== rule.id)
                      }
                    })
                    }
                    className="focus-ring rounded p-0.5 text-tertiary hover:text-danger">
                    
                      <Trash2 className="size-3" aria-hidden />
                    </button>
                  </li>
                )}
              </ul>
              <div className="mt-2 flex gap-1.5">
                <Select
                  value={newRuleKind}
                  onValueChange={(value) => setNewRuleKind(value as 'must' | 'mustNot')}>
                  
                  <SelectTrigger size="sm" className="w-[110px] shrink-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="must">MUST</SelectItem>
                    <SelectItem value="mustNot">MUST NOT</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  value={newRule}
                  onChange={(event) => setNewRule(event.target.value)}
                  placeholder="Write a rule agents must follow"
                  aria-label="New rule" />
                
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!newRule.trim()}
                  onClick={() => {
                    setDraft({
                      ...draft,
                      config: {
                        ...draft.config,
                        rules: [
                        ...draft.config.rules,
                        { id: uid('rule'), kind: newRuleKind, text: newRule.trim() }]

                      }
                    });
                    setNewRule('');
                  }}>
                  
                  <Plus className="size-3.5" aria-hidden />
                </Button>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-raised">
            <div className="border-b border-[var(--border-subtle)] px-3 py-2">
              <SectionLabel>skill.md preview</SectionLabel>
            </div>
            <pre className="scrollbar-slim max-h-[640px] overflow-auto p-3 font-mono text-2xs leading-5 text-muted-foreground">
              {md}
            </pre>
          </div>
        </div>
      </div>
    </div>);

}