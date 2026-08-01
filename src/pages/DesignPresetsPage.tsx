import { useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { cn } from '../lib/cn';
import {
  contrastGrade,
  contrastRatio,
  designPresetToCss,
  designPresetToMarkdown,
  designPresetToTailwind } from
'../engine/presets';
import { uid } from '../engine/format';
import { useActiveProject, useStudio } from '../state/store';
import { SectionLabel } from '../components/primitives/Bits';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Slider } from '../components/ui/Slider';
import type { DesignPreset, DesignTokens } from '../engine/types';

const COLOR_KEYS: (keyof DesignTokens['colors'])[] = [
'background',
'surface',
'overlay',
'primary',
'secondary',
'accent',
'foreground',
'muted',
'border'];


function download(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function SpecimenSheet({ tokens }: {tokens: DesignTokens;}) {
  const { colors, typography, layout, effects, motion } = tokens;
  const radius = `${layout.radius}px`;
  const pad = layout.density === 'compact' ? 10 : layout.density === 'spacious' ? 20 : 14;

  return (
    <div
      className="rounded-xl border p-5"
      style={{
        background: colors.background,
        borderColor: colors.border,
        color: colors.foreground,
        fontFamily: typography.fontFamily,
        letterSpacing: `${typography.tracking}em`
      }}>
      
      <p style={{ fontSize: typography.bodySize * typography.scaleRatio ** 2, fontWeight: typography.headingWeight }}>
        Specimen sheet
      </p>
      <p style={{ fontSize: typography.bodySize, color: colors.muted, marginTop: 4 }}>
        Everything below re-renders from the token set instantly.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          style={{
            background: colors.primary,
            color: colors.background,
            borderRadius: radius,
            padding: `${pad / 2}px ${pad}px`,
            fontSize: typography.bodySize,
            transitionDuration: `${motion.micro}ms`
          }}>
          
          Primary
        </button>
        <button
          type="button"
          style={{
            border: `1px solid ${colors.border}`,
            color: colors.foreground,
            borderRadius: radius,
            padding: `${pad / 2}px ${pad}px`,
            fontSize: typography.bodySize
          }}>
          
          Outline
        </button>
        <button
          type="button"
          style={{
            background: colors.accent,
            color: colors.background,
            borderRadius: radius,
            padding: `${pad / 2}px ${pad}px`,
            fontSize: typography.bodySize
          }}>
          
          Accent
        </button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div
          style={{
            background: colors.surface,
            border: `1px solid ${colors.border}`,
            borderRadius: radius,
            padding: pad,
            boxShadow: `0 ${effects.shadowStrength * 2}px ${effects.shadowStrength * 10}px oklch(0 0 0 / 0.28)`
          }}>
          
          <p style={{ fontSize: typography.bodySize * 1.15, fontWeight: typography.headingWeight }}>Card</p>
          <p style={{ fontSize: typography.bodySize * 0.92, color: colors.muted, marginTop: 4 }}>
            Surface, border, radius and shadow ladder in one unit.
          </p>
          <input
            placeholder="Input"
            style={{
              marginTop: pad,
              width: '100%',
              background: colors.background,
              border: `1px solid ${colors.border}`,
              borderRadius: radius,
              color: colors.foreground,
              padding: `${pad / 2}px ${pad / 1.6}px`,
              fontSize: typography.bodySize * 0.92,
              outline: 'none'
            }} />
          
        </div>
        <div
          style={{
            background: effects.glassBlur > 16 ? `${colors.overlay}cc` : colors.overlay,
            backdropFilter: `blur(${effects.glassBlur}px) saturate(${effects.glassSaturation}%)`,
            border: `1px solid ${colors.border}`,
            borderRadius: radius,
            padding: pad
          }}>
          
          <p style={{ fontSize: typography.bodySize * 1.15, fontWeight: typography.headingWeight }}>
            Overlay / glass
          </p>
          <table style={{ width: '100%', marginTop: pad, fontSize: typography.bodySize * 0.85 }}>
            <tbody>
              {['api-gateway', 'ingest-worker', 'search-index'].map((row) =>
              <tr key={row} style={{ borderTop: `1px solid ${colors.border}` }}>
                  <td style={{ padding: '4px 0' }}>{row}</td>
                  <td style={{ padding: '4px 0', textAlign: 'right', color: colors.muted }}>$1,204</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-2">
        {[0.75, 1, 1.5, 2, 2.75].map((scale) =>
        <span
          key={scale}
          style={{
            fontSize: typography.bodySize * scale,
            fontWeight: scale > 1.4 ? typography.headingWeight : 400
          }}>
          
            Aa
          </span>
        )}
        <span className="flex-1" />
        {[1, 2, 3, 4].map((step) =>
        <span
          key={step}
          style={{
            width: 40,
            height: 26,
            borderRadius: radius,
            background: colors.surface,
            boxShadow: `0 ${step * 2}px ${step * 8}px oklch(0 0 0 / ${0.1 * step})`
          }} />

        )}
      </div>
    </div>);

}

export function DesignPresetsPage() {
  const presets = useStudio((s) => s.designPresets);
  const saveDesignPreset = useStudio((s) => s.saveDesignPreset);
  const applyDesignPreset = useStudio((s) => s.applyDesignPreset);
  const setUi = useStudio((s) => s.setUi);
  const project = useActiveProject();

  const [selectedId, setSelectedId] = useState(project.designPresetId);
  const base = presets.find((p) => p.id === selectedId) ?? presets[0];
  const [draft, setDraft] = useState<DesignPreset>(base);

  useMemo(() => {
    setDraft(base);
    return null;
  }, [base]);

  const patch = (updater: (tokens: DesignTokens) => DesignTokens) =>
  setDraft((prev) => ({ ...prev, tokens: updater(prev.tokens) }));

  const ratio = contrastRatio(draft.tokens.colors.foreground, draft.tokens.colors.background);
  const grade = contrastGrade(ratio);

  return (
    <div className="scrollbar-slim flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1180px] px-6 py-6">
        <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Design Presets</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Presets generate design.md, which the Design and Component agents read directly.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant="outline"
              onClick={() => download('design.md', designPresetToMarkdown(draft))}
              className="gap-1.5">
              
              <Download className="size-3.5" aria-hidden />
              design.md
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => download('tokens.css', designPresetToCss(draft))}
              className="gap-1.5">
              
              <Download className="size-3.5" aria-hidden />
              CSS vars
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => download('tailwind.config.js', designPresetToTailwind(draft))}
              className="gap-1.5">
              
              <Download className="size-3.5" aria-hidden />
              Tailwind
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={() => {
                const copy: DesignPreset = {
                  ...draft,
                  id: uid('dp'),
                  name: `${draft.name} copy`,
                  isBuiltin: false
                };
                saveDesignPreset(copy);
                setSelectedId(copy.id);
              }}>
              
              <Copy className="size-3.5" aria-hidden />
              Duplicate
            </Button>
            <Button
              size="sm"
              className="gap-1.5"
              onClick={() => {
                const saved: DesignPreset = draft.isBuiltin ?
                { ...draft, id: uid('dp'), name: `${draft.name} (custom)`, isBuiltin: false } :
                draft;
                saveDesignPreset(saved);
                applyDesignPreset(saved.id);
                setSelectedId(saved.id);
                setUi({ notice: `${saved.name} saved and set as the project default.` });
              }}>
              
              <Check className="size-3.5" aria-hidden />
              Save & set default
            </Button>
          </div>
        </header>

        <div className="mb-4 flex flex-wrap gap-1.5">
          {presets.map((preset) =>
          <button
            key={preset.id}
            type="button"
            onClick={() => setSelectedId(preset.id)}
            className={cn(
              'focus-ring flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors duration-120',
              preset.id === selectedId ?
              'border-primary bg-primary/10' :
              'border-[var(--border-subtle)] hover:bg-overlay'
            )}>
            
              <span className="flex gap-0.5" aria-hidden>
                {[preset.tokens.colors.background, preset.tokens.colors.primary, preset.tokens.colors.accent].map(
                (color) =>
                <span key={color} className="size-3 rounded-sm" style={{ background: color }} />

              )}
              </span>
              {preset.name}
              {project.designPresetId === preset.id &&
            <span className="rounded bg-overlay px-1 text-2xs text-tertiary">default</span>
            }
            </button>
          )}
        </div>

        <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
          <div className="space-y-4 rounded-xl border border-[var(--border-subtle)] bg-raised p-3.5">
            <label className="block">
              <SectionLabel>Preset name</SectionLabel>
              <Input
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                className="mt-1" />
              
            </label>

            <div>
              <div className="flex items-center justify-between">
                <SectionLabel>Colors</SectionLabel>
                <span
                  className={cn(
                    'rounded border px-1.5 text-2xs',
                    grade === 'Fail' ?
                    'border-[var(--danger)]/50 text-danger' :
                    'border-[var(--success)]/50 text-success'
                  )}>
                  
                  {ratio.toFixed(1)}:1 · {grade}
                </span>
              </div>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                {COLOR_KEYS.map((key) =>
                <label key={key} className="flex flex-col gap-1">
                    <span className="truncate text-2xs text-tertiary">{key}</span>
                    <input
                    type="color"
                    value={draft.tokens.colors[key]}
                    onChange={(event) =>
                    patch((tokens) => ({
                      ...tokens,
                      colors: { ...tokens.colors, [key]: event.target.value }
                    }))
                    }
                    className="h-7 w-full cursor-pointer rounded border border-[var(--border-subtle)] bg-transparent"
                    aria-label={`${key} color`} />
                  
                  </label>
                )}
              </div>
            </div>

            <div>
              <SectionLabel>Typography</SectionLabel>
              <div className="mt-1.5 space-y-2">
                <Input
                  value={draft.tokens.typography.fontFamily}
                  onChange={(event) =>
                  patch((t) => ({ ...t, typography: { ...t.typography, fontFamily: event.target.value } }))
                  }
                  aria-label="Font family" />
                
                <div>
                  <p className="num text-2xs text-tertiary">
                    Body {draft.tokens.typography.bodySize}px · scale {draft.tokens.typography.scaleRatio.toFixed(2)}
                  </p>
                  <Slider
                    value={[draft.tokens.typography.bodySize]}
                    min={12}
                    max={18}
                    step={1}
                    onValueChange={([v]) =>
                    patch((t) => ({ ...t, typography: { ...t.typography, bodySize: v } }))
                    }
                    className="mt-2" />
                  
                  <Slider
                    value={[draft.tokens.typography.scaleRatio * 100]}
                    min={110}
                    max={140}
                    step={1}
                    onValueChange={([v]) =>
                    patch((t) => ({ ...t, typography: { ...t.typography, scaleRatio: v / 100 } }))
                    }
                    className="mt-2" />
                  
                </div>
              </div>
            </div>

            <div>
              <SectionLabel>Layout & effects</SectionLabel>
              <p className="num mt-1.5 text-2xs text-tertiary">Radius {draft.tokens.layout.radius}px</p>
              <Slider
                value={[draft.tokens.layout.radius]}
                min={0}
                max={24}
                step={1}
                onValueChange={([v]) => patch((t) => ({ ...t, layout: { ...t.layout, radius: v } }))}
                className="mt-2" />
              
              <p className="num mt-2 text-2xs text-tertiary">Glass blur {draft.tokens.effects.glassBlur}px</p>
              <Slider
                value={[draft.tokens.effects.glassBlur]}
                min={0}
                max={40}
                step={2}
                onValueChange={([v]) => patch((t) => ({ ...t, effects: { ...t.effects, glassBlur: v } }))}
                className="mt-2" />
              
              <p className="num mt-2 text-2xs text-tertiary">
                Shadow strength {draft.tokens.effects.shadowStrength}
              </p>
              <Slider
                value={[draft.tokens.effects.shadowStrength]}
                min={0}
                max={4}
                step={1}
                onValueChange={([v]) => patch((t) => ({ ...t, effects: { ...t.effects, shadowStrength: v } }))}
                className="mt-2" />
              
            </div>

            <div>
              <SectionLabel>Motion</SectionLabel>
              <p className="num mt-1.5 text-2xs text-tertiary">
                {draft.tokens.motion.micro} / {draft.tokens.motion.standard} /{' '}
                {draft.tokens.motion.emphasized}ms
              </p>
              <Slider
                value={[draft.tokens.motion.standard]}
                min={120}
                max={400}
                step={10}
                onValueChange={([v]) =>
                patch((t) => ({
                  ...t,
                  motion: { ...t.motion, standard: v, emphasized: Math.round(v * 1.6) }
                }))
                }
                className="mt-2" />
              
              <p className="mt-2 font-mono text-2xs text-tertiary">{draft.tokens.motion.easing}</p>
            </div>
          </div>

          <SpecimenSheet tokens={draft.tokens} />
        </div>
      </div>
    </div>);

}