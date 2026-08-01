import type { DesignPreset, DesignTokens, SkillPreset } from './types';

const BASE: DesignTokens = {
  colors: {
    background: '#0b0d12',
    surface: '#14161d',
    overlay: '#1b1e27',
    primary: '#7c6bf7',
    secondary: '#2a2e3a',
    accent: '#4cc8f5',
    foreground: '#f5f6f8',
    muted: '#a3a9b8',
    border: '#252935'
  },
  typography: {
    fontFamily: 'Geist',
    monoFamily: 'Geist Mono',
    scaleRatio: 1.25,
    bodySize: 14,
    headingWeight: 600,
    tracking: -0.011
  },
  layout: { spacingBase: 4, radius: 8, containerWidth: 1280, density: 'comfortable' },
  effects: {
    shadowStrength: 2,
    glassBlur: 24,
    glassSaturation: 180,
    borderOpacity: 0.1,
    glow: false,
    noise: false
  },
  motion: {
    micro: 120,
    standard: 200,
    emphasized: 320,
    easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
    springStiffness: 380,
    springDamping: 32
  }
};

function preset(
id: string,
name: string,
description: string,
overrides: {
  colors?: Partial<DesignTokens['colors']>;
  typography?: Partial<DesignTokens['typography']>;
  layout?: Partial<DesignTokens['layout']>;
  effects?: Partial<DesignTokens['effects']>;
  motion?: Partial<DesignTokens['motion']>;
})
: DesignPreset {
  return {
    id,
    name,
    description,
    isBuiltin: true,
    tokens: {
      colors: { ...BASE.colors, ...overrides.colors },
      typography: { ...BASE.typography, ...overrides.typography },
      layout: { ...BASE.layout, ...overrides.layout },
      effects: { ...BASE.effects, ...overrides.effects },
      motion: { ...BASE.motion, ...overrides.motion }
    }
  };
}

export const BUILTIN_DESIGN_PRESETS: DesignPreset[] = [
preset('dp_liquid_glass', 'Apple Liquid Glass', 'Translucent depth, generous radii, optical softness.', {
  colors: {
    background: '#0a0a0c',
    surface: '#16161a',
    overlay: '#1f1f25',
    primary: '#0a84ff',
    accent: '#64d2ff',
    foreground: '#f7f7f9',
    muted: '#a1a1aa',
    border: '#2c2c33'
  },
  typography: { fontFamily: 'SF Pro Display, Geist', scaleRatio: 1.2, tracking: -0.014 },
  layout: { radius: 18, density: 'spacious' },
  effects: { glassBlur: 32, glassSaturation: 200, shadowStrength: 3, glow: true, borderOpacity: 0.12 },
  motion: { emphasized: 400, springStiffness: 300, springDamping: 28 }
}),
preset('dp_arc', 'Arc Browser', 'Playful chroma, soft cards, expressive accents.', {
  colors: {
    background: '#12101a',
    surface: '#1b1826',
    overlay: '#241f33',
    primary: '#ff6b8a',
    accent: '#8b7cf6',
    foreground: '#f6f3ff',
    muted: '#a99fc4',
    border: '#2e2841'
  },
  typography: { scaleRatio: 1.28, headingWeight: 700 },
  layout: { radius: 16, density: 'comfortable' },
  effects: { glassBlur: 28, glow: true, noise: true, shadowStrength: 2 }
}),
preset('dp_linear', 'Linear', 'Dense, hairline-driven, ruthlessly quiet.', {
  colors: {
    background: '#08090a',
    surface: '#101112',
    overlay: '#18191b',
    primary: '#5e6ad2',
    accent: '#7f83f5',
    foreground: '#f7f8f8',
    muted: '#8a8f98',
    border: '#1f2023'
  },
  typography: { scaleRatio: 1.2, bodySize: 13, tracking: -0.012 },
  layout: { radius: 6, density: 'compact' },
  effects: { glassBlur: 20, shadowStrength: 1, borderOpacity: 0.08 },
  motion: { micro: 100, standard: 160, emphasized: 260 }
}),
preset('dp_vercel', 'Vercel', 'Monochrome precision with a single sharp accent.', {
  colors: {
    background: '#000000',
    surface: '#0a0a0a',
    overlay: '#141414',
    primary: '#ffffff',
    secondary: '#1f1f1f',
    accent: '#0070f3',
    foreground: '#ededed',
    muted: '#8f8f8f',
    border: '#242424'
  },
  typography: { scaleRatio: 1.25, headingWeight: 600, tracking: -0.02 },
  layout: { radius: 8, density: 'comfortable' },
  effects: { glassBlur: 16, shadowStrength: 1, borderOpacity: 0.14 }
}),
preset('dp_stripe', 'Stripe', 'Confident indigo, layered elevation, editorial rhythm.', {
  colors: {
    background: '#0a0f1e',
    surface: '#111832',
    overlay: '#182042',
    primary: '#635bff',
    accent: '#00d4ff',
    foreground: '#f6f9fc',
    muted: '#a3acc9',
    border: '#232c50'
  },
  typography: { scaleRatio: 1.33, headingWeight: 700 },
  layout: { radius: 10, containerWidth: 1140 },
  effects: { shadowStrength: 3, glassBlur: 22 }
}),
preset('dp_fluent', 'Fluent Design', 'Acrylic surfaces, reveal highlights, Microsoft cadence.', {
  colors: {
    background: '#101014',
    surface: '#1b1b20',
    overlay: '#26262c',
    primary: '#4cc2ff',
    accent: '#60cdff',
    foreground: '#ffffff',
    muted: '#a6a6ad',
    border: '#33333a'
  },
  typography: { fontFamily: 'Segoe UI Variable, Geist', scaleRatio: 1.22 },
  layout: { radius: 7, density: 'comfortable' },
  effects: { glassBlur: 30, glassSaturation: 160, glow: true }
}),
preset('dp_material3', 'Material 3', 'Tonal palette, large radii, expressive elevation.', {
  colors: {
    background: '#131318',
    surface: '#1e1e26',
    overlay: '#292933',
    primary: '#b8a6ff',
    accent: '#7ad3c0',
    foreground: '#e6e1e9',
    muted: '#cac4d0',
    border: '#332f3d'
  },
  typography: { fontFamily: 'Roboto Flex, Geist', scaleRatio: 1.3 },
  layout: { radius: 20, density: 'spacious' },
  effects: { shadowStrength: 3, glassBlur: 12 },
  motion: { standard: 250, emphasized: 400, easing: 'cubic-bezier(0.2, 0, 0, 1)' }
}),
preset('dp_notion', 'Notion', 'Editorial neutrality, calm type, minimal chrome.', {
  colors: {
    background: '#191919',
    surface: '#202020',
    overlay: '#2a2a2a',
    primary: '#e9e9e7',
    secondary: '#2f2f2f',
    accent: '#f2994a',
    foreground: '#e9e9e7',
    muted: '#9b9a97',
    border: '#2f2f2f'
  },
  typography: { fontFamily: 'Inter, Geist', scaleRatio: 1.2, bodySize: 15, tracking: -0.004 },
  layout: { radius: 4, containerWidth: 900, density: 'comfortable' },
  effects: { glassBlur: 10, shadowStrength: 1, borderOpacity: 0.08 }
}),
preset('dp_custom_premium', 'Custom Premium', 'The studio default: near-black depth, indigo-violet accent.', {
  colors: {
    background: '#0c0d14',
    surface: '#15161f',
    overlay: '#1c1e29',
    primary: '#7f6bff',
    accent: '#4dd4f0',
    foreground: '#f6f7fa',
    muted: '#a5abbd',
    border: '#242734'
  },
  layout: { radius: 12 },
  effects: { glassBlur: 24, glow: true, shadowStrength: 2 }
})];


export const BUILTIN_SKILL_PRESETS: SkillPreset[] = [
{
  id: 'sp_react_strict',
  name: 'React 19 · Strict',
  description: 'TypeScript strict, feature-first folders, tokens only, AA accessibility.',
  isBuiltin: true,
  config: {
    framework: 'React 19 + Vite',
    styling: 'Tailwind CSS v4 + CSS variables',
    uiLibrary: 'shadcn/ui + Radix',
    architecture: 'Feature-first modules, engine/state/ui separation',
    typescript: 'strict',
    a11y: 'AA',
    testing: 'Vitest unit + Playwright smoke',
    seo: true,
    perfBudget: 'LCP < 1.5s · INP < 100ms · no CLS while streaming',
    rules: [
    { id: 'r1', kind: 'must', text: 'Use named exports only — never default exports.' },
    { id: 'r2', kind: 'must', text: 'Every style value must reference a design token.' },
    { id: 'r3', kind: 'must', text: 'Handle loading, empty and error states in every view.' },
    { id: 'r4', kind: 'mustNot', text: 'Never introduce a dependency absent from package.json.' },
    { id: 'r5', kind: 'mustNot', text: 'Never use `any`; discriminated unions over optional soup.' },
    { id: 'r6', kind: 'mustNot', text: 'Never duplicate a component already in the registry.' }]

  }
},
{
  id: 'sp_next_app',
  name: 'Next.js · App Router',
  description: 'Server-first components, route groups, metadata everywhere.',
  isBuiltin: true,
  config: {
    framework: 'Next.js 15 App Router',
    styling: 'Tailwind CSS v4',
    uiLibrary: 'shadcn/ui',
    architecture: 'Route groups + colocated server actions',
    typescript: 'strict',
    a11y: 'AA',
    testing: 'Vitest + Playwright e2e',
    seo: true,
    perfBudget: 'Lighthouse ≥ 95 all categories',
    rules: [
    { id: 'r1', kind: 'must', text: 'Default to server components; mark client boundaries explicitly.' },
    { id: 'r2', kind: 'must', text: 'Validate every boundary with Zod.' },
    { id: 'r3', kind: 'mustNot', text: 'Never fetch in a client component when a server component can.' }]

  }
},
{
  id: 'sp_prototype',
  name: 'Prototype Velocity',
  description: 'Looser rules for concept work — still tokenised, still typed.',
  isBuiltin: true,
  config: {
    framework: 'React 19 + Vite',
    styling: 'Tailwind CSS',
    uiLibrary: 'shadcn/ui',
    architecture: 'Single feature folder',
    typescript: 'loose',
    a11y: 'A',
    testing: 'None',
    seo: false,
    perfBudget: 'Best effort',
    rules: [
    { id: 'r1', kind: 'must', text: 'Ship a designed empty state for every list.' },
    { id: 'r2', kind: 'mustNot', text: 'Never hardcode colors outside the token set.' }]

  }
}];


/* ------------------------------------------------------- markdown emitters */

export function designPresetToMarkdown(p: DesignPreset): string {
  const t = p.tokens;
  return `# Design System — ${p.name}

${p.description}

## Palette
- Background \`${t.colors.background}\` · Surface \`${t.colors.surface}\` · Overlay \`${t.colors.overlay}\`
- Primary \`${t.colors.primary}\` · Accent \`${t.colors.accent}\` · Border \`${t.colors.border}\`
- Foreground \`${t.colors.foreground}\` · Muted \`${t.colors.muted}\`

## Typography
${t.typography.fontFamily} for UI, ${t.typography.monoFamily} for code. Body ${t.typography.bodySize}px,
modular scale ${t.typography.scaleRatio}, headings at weight ${t.typography.headingWeight},
tracking ${t.typography.tracking}em tightening as size grows.

## Layout
${t.layout.spacingBase}px spacing base, radius ${t.layout.radius}px, container ${t.layout.containerWidth}px,
${t.layout.density} density. Hairline 1px borders at ${Math.round(t.effects.borderOpacity * 100)}% opacity.

## Motion
${t.motion.micro}ms micro / ${t.motion.standard}ms standard / ${t.motion.emphasized}ms emphasized,
easing ${t.motion.easing}, springs at stiffness ${t.motion.springStiffness} damping ${t.motion.springDamping}.

\`\`\`json
${JSON.stringify(t, null, 2)}
\`\`\`
`;
}

export function skillPresetToMarkdown(p: SkillPreset): string {
  const c = p.config;
  const musts = c.rules.filter((r) => r.kind === 'must').map((r) => `- MUST ${r.text}`).join('\n');
  const mustNots = c.rules.
  filter((r) => r.kind === 'mustNot').
  map((r) => `- MUST NOT ${r.text}`).
  join('\n');
  return `# Engineering Skill — ${p.name}

## Stack
- Framework: ${c.framework}
- Styling: ${c.styling}
- UI library: ${c.uiLibrary}
- Architecture: ${c.architecture}

## Quality bar
- TypeScript: ${c.typescript}
- Accessibility: WCAG ${c.a11y}
- Testing: ${c.testing}
- SEO/metadata: ${c.seo ? 'required' : 'not required'}
- Performance budget: ${c.perfBudget}

## Rules
${musts}
${mustNots}

## Folder structure
\`\`\`
engine/     domain logic, no JSX
state/      stores and selectors
components/ presentation, one component per file
pages/      route-level composition
\`\`\`
`;
}

export function designPresetToCss(p: DesignPreset): string {
  const t = p.tokens;
  return `:root {
  --background: ${t.colors.background};
  --surface: ${t.colors.surface};
  --overlay: ${t.colors.overlay};
  --primary: ${t.colors.primary};
  --secondary: ${t.colors.secondary};
  --accent: ${t.colors.accent};
  --foreground: ${t.colors.foreground};
  --muted: ${t.colors.muted};
  --border: ${t.colors.border};
  --radius: ${t.layout.radius}px;
  --spacing-base: ${t.layout.spacingBase}px;
  --duration-micro: ${t.motion.micro}ms;
  --duration-standard: ${t.motion.standard}ms;
  --duration-emphasized: ${t.motion.emphasized}ms;
  --ease-entrance: ${t.motion.easing};
}`;
}

export function designPresetToTailwind(p: DesignPreset): string {
  const t = p.tokens;
  return `export default {
  theme: {
    extend: {
      colors: {
        background: '${t.colors.background}',
        surface: '${t.colors.surface}',
        primary: '${t.colors.primary}',
        accent: '${t.colors.accent}',
        border: '${t.colors.border}'
      },
      borderRadius: { DEFAULT: '${t.layout.radius}px' },
      fontFamily: { sans: ['${t.typography.fontFamily}'], mono: ['${t.typography.monoFamily}'] },
      transitionDuration: { standard: '${t.motion.standard}ms' }
    }
  }
}`;
}

/* ------------------------------------------------------- contrast checking */

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const int = parseInt(full.slice(0, 6) || '000000', 16);
  return [int >> 16 & 255, int >> 8 & 255, int & 255];
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  if (!a.startsWith('#') || !b.startsWith('#')) return 0;
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export function contrastGrade(ratio: number): 'AAA' | 'AA' | 'AA Large' | 'Fail' {
  if (ratio >= 7) return 'AAA';
  if (ratio >= 4.5) return 'AA';
  if (ratio >= 3) return 'AA Large';
  return 'Fail';
}