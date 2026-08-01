import { BUILTIN_DESIGN_PRESETS, BUILTIN_SKILL_PRESETS, designPresetToMarkdown, skillPresetToMarkdown } from './presets';
import { computeCost, defaultModelForClass } from './modelCatalog';
import { AGENT_MODEL_CLASS } from './modelClasses';
import { estimateTokens, hash } from './format';
import type {
  AgentId,
  ComponentEntry,
  Decision,
  DependencyEdge,
  FileIndexEntry,
  MemoryDoc,
  Project,
  Task,
  UsageEvent } from
'./types';

const DAY = 86_400_000;
const NOW = Date.now();

/** deterministic 0..1 from a string seed */
function rnd(seed: string): number {
  return parseInt(hash(seed), 16) % 10_000 / 10_000;
}

function pick<T>(seed: string, list: T[]): T {
  return list[Math.floor(rnd(seed) * list.length) % list.length];
}

/* ------------------------------------------------------------- projects */

export const WORKSPACE = {
  id: 'ws_acme',
  name: 'Acme Labs',
  slug: 'acme-labs',
  plan: 'Team',
  monthlyBudgetCents: 5000,
  softWarnAt: 0.8
};

export const PROJECTS: Project[] = [
{
  id: 'prj_nimbus',
  name: 'Nimbus Dashboard',
  slug: 'nimbus-dashboard',
  description: 'Multi-tenant analytics dashboard for infrastructure spend and reliability.',
  status: 'active',
  designPresetId: 'dp_custom_premium',
  skillPresetId: 'sp_react_strict',
  memoryVersion: 7,
  createdAt: NOW - DAY * 96,
  indexedAt: NOW - DAY * 0.3
},
{
  id: 'prj_atlas',
  name: 'Atlas Marketing',
  slug: 'atlas-marketing',
  description: 'Public marketing site and pricing experience for the Atlas platform.',
  status: 'active',
  designPresetId: 'dp_stripe',
  skillPresetId: 'sp_next_app',
  memoryVersion: 3,
  createdAt: NOW - DAY * 41,
  indexedAt: NOW - DAY * 6
},
{
  id: 'prj_orbit',
  name: 'Orbit Mobile',
  slug: 'orbit-mobile',
  description: 'Companion app concept — not indexed yet.',
  status: 'draft',
  designPresetId: 'dp_liquid_glass',
  skillPresetId: 'sp_prototype',
  memoryVersion: 1,
  createdAt: NOW - DAY * 4,
  indexedAt: null
}];


/* ----------------------------------------------------------- file index */

const FEATURES = [
'billing',
'usage',
'reliability',
'alerts',
'teams',
'settings',
'onboarding',
'reports',
'integrations',
'audit'];


const UI_PARTS = ['Header', 'Table', 'Filters', 'Chart', 'Detail', 'EmptyState', 'Card', 'Drawer'];
const HOOK_PARTS = ['Query', 'Mutation', 'Filters', 'Selection', 'Polling'];

interface FileSpec {
  path: string;
  language: string;
  summary: string;
  exports: string[];
  imports: string[];
  symbols: string[];
  tags: string[];
}

function buildFileSpecs(prefix: string, features: string[]): FileSpec[] {
  const specs: FileSpec[] = [];

  const core: FileSpec[] = [
  {
    path: `${prefix}/app/router.tsx`,
    language: 'tsx',
    summary: 'Declares every application route and lazy-loads feature entry points.',
    exports: ['AppRouter'],
    imports: [`${prefix}/app/layout.tsx`],
    symbols: ['AppRouter', 'routes'],
    tags: ['routing', 'core']
  },
  {
    path: `${prefix}/app/layout.tsx`,
    language: 'tsx',
    summary: 'App shell: navigation rail, content region and global toasts.',
    exports: ['AppLayout'],
    imports: [`${prefix}/components/nav/SideNav.tsx`],
    symbols: ['AppLayout'],
    tags: ['layout', 'core']
  },
  {
    path: `${prefix}/lib/tokens.ts`,
    language: 'ts',
    summary: 'Design token exports consumed by every component; single source of style truth.',
    exports: ['tokens', 'spacing', 'radii'],
    imports: [],
    symbols: ['tokens', 'spacing', 'radii', 'motion'],
    tags: ['tokens', 'design', 'always']
  },
  {
    path: `${prefix}/lib/api.ts`,
    language: 'ts',
    summary: 'Typed fetch wrapper with error normalisation and auth header injection.',
    exports: ['api', 'ApiError'],
    imports: [`${prefix}/types/api.ts`],
    symbols: ['api', 'ApiError', 'request'],
    tags: ['data', 'core']
  },
  {
    path: `${prefix}/types/api.ts`,
    language: 'ts',
    summary: 'Response and payload types for every endpoint the client touches.',
    exports: ['ApiResponse', 'Paginated', 'ErrorShape'],
    imports: [],
    symbols: ['ApiResponse', 'Paginated', 'ErrorShape'],
    tags: ['types', 'always']
  },
  {
    path: `${prefix}/types/domain.ts`,
    language: 'ts',
    summary: 'Core domain models — account, workspace, invoice, incident, alert rule.',
    exports: ['Account', 'Invoice', 'Incident', 'AlertRule'],
    imports: [],
    symbols: ['Account', 'Invoice', 'Incident', 'AlertRule'],
    tags: ['types', 'always']
  },
  {
    path: `${prefix}/components/nav/SideNav.tsx`,
    language: 'tsx',
    summary: 'Primary navigation with collapsible sections and active-route treatment.',
    exports: ['SideNav'],
    imports: [`${prefix}/lib/tokens.ts`],
    symbols: ['SideNav', 'NavSection'],
    tags: ['ui', 'nav']
  },
  {
    path: `${prefix}/state/session.ts`,
    language: 'ts',
    summary: 'Session store holding the active workspace, user and permissions.',
    exports: ['useSession'],
    imports: [`${prefix}/lib/api.ts`],
    symbols: ['useSession', 'SessionState'],
    tags: ['state', 'core']
  }];

  specs.push(...core);

  for (const feature of features) {
    const Feature = feature[0].toUpperCase() + feature.slice(1);
    specs.push({
      path: `${prefix}/features/${feature}/${Feature}Page.tsx`,
      language: 'tsx',
      summary: `Route-level composition for ${feature}: loads data, orchestrates ${feature} views and states.`,
      exports: [`${Feature}Page`],
      imports: [`${prefix}/features/${feature}/use${Feature}Query.ts`, `${prefix}/app/layout.tsx`],
      symbols: [`${Feature}Page`],
      tags: ['page', feature]
    });
    for (const part of UI_PARTS) {
      specs.push({
        path: `${prefix}/features/${feature}/${Feature}${part}.tsx`,
        language: 'tsx',
        summary: `${part} surface for ${feature}. Reads tokens, handles loading and empty states.`,
        exports: [`${Feature}${part}`],
        imports: [`${prefix}/lib/tokens.ts`, `${prefix}/features/${feature}/${Feature}Page.tsx`],
        symbols: [`${Feature}${part}`, `${Feature}${part}Props`],
        tags: ['ui', feature, part.toLowerCase()]
      });
    }
    for (const hook of HOOK_PARTS) {
      specs.push({
        path: `${prefix}/features/${feature}/use${Feature}${hook}.ts`,
        language: 'ts',
        summary: `${hook} hook for ${feature}; owns cache keys and optimistic updates.`,
        exports: [`use${Feature}${hook}`],
        imports: [`${prefix}/lib/api.ts`, `${prefix}/types/domain.ts`],
        symbols: [`use${Feature}${hook}`],
        tags: ['hook', feature]
      });
    }
    specs.push({
      path: `${prefix}/features/${feature}/${feature}.utils.ts`,
      language: 'ts',
      summary: `Pure helpers for ${feature}: formatting, grouping and threshold math.`,
      exports: [`format${Feature}`, `group${Feature}`],
      imports: [],
      symbols: [`format${Feature}`, `group${Feature}`],
      tags: ['util', feature]
    });
  }
  return specs;
}

function toFileEntry(projectId: string, spec: FileSpec, i: number): FileIndexEntry {
  const seed = `${projectId}:${spec.path}`;
  const size = 900 + Math.floor(rnd(`${seed}:size`) * 7400);
  return {
    id: `file_${hash(seed)}`,
    projectId,
    path: spec.path,
    language: spec.language,
    size,
    tokens: Math.round(size / 3.7),
    hash: hash(`${seed}:content`),
    summary: spec.summary,
    exports: spec.exports,
    imports: spec.imports,
    symbols: spec.symbols,
    tags: spec.tags,
    editFrequency: Math.round(rnd(`${seed}:edits`) * 22),
    lastIndexedAt: NOW - Math.floor(rnd(`${seed}:idx`) * DAY * 9),
    stale: rnd(`${seed}:stale`) > 0.93 || i % 47 === 0
  };
}

const nimbusSpecs = buildFileSpecs('src', FEATURES);
const atlasSpecs = buildFileSpecs('app', ['pricing', 'blog', 'careers', 'docs']);

export const FILES: FileIndexEntry[] = [
...nimbusSpecs.map((s, i) => toFileEntry('prj_nimbus', s, i)),
...atlasSpecs.map((s, i) => toFileEntry('prj_atlas', s, i))];


export const EDGES: DependencyEdge[] = FILES.flatMap((file) =>
file.imports.
map((imp) => {
  const target = FILES.find((f) => f.projectId === file.projectId && f.path === imp);
  return target ? { from: file.id, to: target.id, kind: 'import' as const } : null;
}).
filter((e): e is DependencyEdge => e !== null)
);

/* ---------------------------------------------------- component registry */

interface RegistrySpec {
  name: string;
  category: string;
  description: string;
  props: [string, string, boolean, string][];
  variants: string[];
  tokensUsed: string[];
  demo: string;
}

const REGISTRY_SPECS: RegistrySpec[] = [
{
  name: 'Button',
  category: 'Actions',
  description: 'Primary action control with six variants and four sizes.',
  props: [
  ['variant', "'primary' | 'secondary' | 'ghost' | 'outline' | 'danger' | 'link'", false, 'Visual weight'],
  ['size', "'xs' | 'sm' | 'md' | 'lg'", false, 'Control height'],
  ['loading', 'boolean', false, 'Swaps label for a spinner and blocks input'],
  ['icon', 'ReactNode', false, 'Leading icon, optically aligned to the label baseline']],

  variants: ['primary', 'secondary', 'ghost', 'outline', 'danger', 'link'],
  tokensUsed: ['color.primary', 'radius.md', 'motion.micro', 'space.2'],
  demo: 'button'
},
{
  name: 'IconButton',
  category: 'Actions',
  description: 'Square icon-only control with a required accessible label.',
  props: [
  ['label', 'string', true, 'Accessible name — required'],
  ['size', "'xs' | 'sm' | 'md'", false, 'Square footprint']],

  variants: ['ghost', 'outline', 'solid'],
  tokensUsed: ['radius.md', 'color.muted', 'motion.micro'],
  demo: 'button'
},
{
  name: 'MetricCard',
  category: 'Data display',
  description: 'Headline metric with delta, sparkline and optional threshold state.',
  props: [
  ['label', 'string', true, 'Metric name'],
  ['value', 'string | number', true, 'Formatted value, tabular numerals'],
  ['delta', 'number', false, 'Period-over-period change'],
  ['trend', 'number[]', false, 'Sparkline series']],

  variants: ['default', 'compact', 'alerting'],
  tokensUsed: ['color.surface', 'radius.lg', 'space.4', 'type.metric'],
  demo: 'stat'
},
{
  name: 'DataTable',
  category: 'Data display',
  description: 'Virtualised table with sorting, sticky header, row selection and empty state.',
  props: [
  ['columns', 'Column<T>[]', true, 'Column definitions with accessors'],
  ['rows', 'T[]', true, 'Row data'],
  ['sort', 'SortState', false, 'Controlled sort'],
  ['onRowClick', '(row: T) => void', false, 'Row activation']],

  variants: ['default', 'compact', 'bordered'],
  tokensUsed: ['color.border', 'space.3', 'type.sm'],
  demo: 'table'
},
{
  name: 'Chart',
  category: 'Data display',
  description: 'Token-aware chart wrapper for area, bar and line series.',
  props: [
  ['type', "'area' | 'bar' | 'line'", true, 'Series shape'],
  ['data', 'Point[]', true, 'Series data'],
  ['height', 'number', false, 'Fixed pixel height']],

  variants: ['area', 'bar', 'line'],
  tokensUsed: ['color.chart1', 'color.chart2', 'radius.sm'],
  demo: 'chart'
},
{
  name: 'TextField',
  category: 'Forms',
  description: 'Labelled text input with description, error and character counter.',
  props: [
  ['label', 'string', true, 'Visible label, bound via id'],
  ['error', 'string', false, 'Error message; sets aria-invalid'],
  ['hint', 'string', false, 'Helper text']],

  variants: ['default', 'with-icon', 'invalid'],
  tokensUsed: ['color.input', 'radius.md', 'ring.accent'],
  demo: 'input'
},
{
  name: 'SelectField',
  category: 'Forms',
  description: 'Accessible select built on Radix with grouped options.',
  props: [
  ['options', 'Option[]', true, 'Selectable options'],
  ['value', 'string', false, 'Controlled value']],

  variants: ['default', 'grouped', 'inline'],
  tokensUsed: ['color.popover', 'radius.md', 'motion.standard'],
  demo: 'input'
},
{
  name: 'Modal',
  category: 'Overlays',
  description: 'Focus-trapped dialog with scroll-locked body and layered shadow.',
  props: [
  ['open', 'boolean', true, 'Controlled visibility'],
  ['title', 'string', true, 'Dialog title, announced on open'],
  ['size', "'sm' | 'md' | 'lg'", false, 'Max width']],

  variants: ['default', 'destructive', 'wide'],
  tokensUsed: ['color.overlay', 'shadow.overlay', 'motion.emphasized'],
  demo: 'modal'
},
{
  name: 'Drawer',
  category: 'Overlays',
  description: 'Side sheet with spring entrance and swipe dismiss on touch.',
  props: [
  ['side', "'left' | 'right'", false, 'Anchor edge'],
  ['open', 'boolean', true, 'Controlled visibility']],

  variants: ['left', 'right'],
  tokensUsed: ['color.surface', 'motion.spring', 'shadow.overlay'],
  demo: 'modal'
},
{
  name: 'Toast',
  category: 'Feedback',
  description: 'Transient notification with action slot and reduced-motion fallback.',
  props: [
  ['title', 'string', true, 'Headline'],
  ['action', 'ReactNode', false, 'Single recovery action']],

  variants: ['info', 'success', 'warning', 'danger'],
  tokensUsed: ['color.success', 'radius.md', 'motion.standard'],
  demo: 'badge'
},
{
  name: 'StatusBadge',
  category: 'Feedback',
  description: 'Compact state pill with a 6px status dot.',
  props: [
  ['status', "'healthy' | 'degraded' | 'down' | 'unknown'", true, 'Status value'],
  ['label', 'string', false, 'Override text']],

  variants: ['healthy', 'degraded', 'down', 'unknown'],
  tokensUsed: ['color.success', 'color.warning', 'color.danger'],
  demo: 'badge'
},
{
  name: 'EmptyState',
  category: 'Feedback',
  description: 'Designed empty surface with one primary action and optional illustration.',
  props: [
  ['title', 'string', true, 'What is missing'],
  ['action', 'ReactNode', false, 'Single primary action']],

  variants: ['default', 'compact', 'error'],
  tokensUsed: ['type.md', 'color.muted', 'space.6'],
  demo: 'empty'
},
{
  name: 'Toolbar',
  category: 'Navigation',
  description: 'Filter and action bar with overflow collapsing.',
  props: [
  ['dense', 'boolean', false, 'Compact height'],
  ['actions', 'ReactNode', false, 'Trailing actions']],

  variants: ['default', 'dense'],
  tokensUsed: ['color.border', 'space.2'],
  demo: 'toolbar'
},
{
  name: 'Tabs',
  category: 'Navigation',
  description: 'Animated underline tabs with keyboard roving focus.',
  props: [
  ['items', 'TabItem[]', true, 'Tab definitions'],
  ['value', 'string', true, 'Active tab id']],

  variants: ['underline', 'pill'],
  tokensUsed: ['color.primary', 'motion.standard'],
  demo: 'nav'
},
{
  name: 'Breadcrumbs',
  category: 'Navigation',
  description: 'Truncating breadcrumb trail with overflow menu.',
  props: [['items', 'Crumb[]', true, 'Trail items']],
  variants: ['default', 'compact'],
  tokensUsed: ['color.muted', 'type.sm'],
  demo: 'nav'
},
{
  name: 'Panel',
  category: 'Layout',
  description: 'Surface primitive with header, hairline border and optional glass.',
  props: [
  ['title', 'string', false, 'Panel header'],
  ['glass', 'boolean', false, 'Enable one glass layer']],

  variants: ['solid', 'glass'],
  tokensUsed: ['color.surface', 'radius.lg', 'shadow.raised'],
  demo: 'card'
},
{
  name: 'SplitLayout',
  category: 'Layout',
  description: 'Two-column resizable layout with persisted sizes.',
  props: [
  ['initial', 'number', false, 'Initial left percentage'],
  ['min', 'number', false, 'Minimum pane percentage']],

  variants: ['default'],
  tokensUsed: ['color.border', 'space.0'],
  demo: 'card'
},
{
  name: 'FilterChip',
  category: 'Forms',
  description: 'Removable filter token with count badge.',
  props: [
  ['label', 'string', true, 'Filter label'],
  ['count', 'number', false, 'Matching rows']],

  variants: ['default', 'active'],
  tokensUsed: ['radius.full', 'color.accent'],
  demo: 'badge'
}];


export const COMPONENTS: ComponentEntry[] = REGISTRY_SPECS.map((spec, i) => ({
  id: `cmp_${hash(spec.name)}`,
  projectId: 'prj_nimbus',
  name: spec.name,
  path: `src/components/${spec.category.toLowerCase().replace(/\s+/g, '-')}/${spec.name}.tsx`,
  category: spec.category,
  description: spec.description,
  props: spec.props.map(([name, type, required, description]) => ({
    name,
    type,
    required,
    description
  })),
  variants: spec.variants,
  dependencies: i % 3 === 0 ? ['lib/tokens.ts'] : ['lib/tokens.ts', 'lib/cn.ts'],
  tokensUsed: spec.tokensUsed,
  tokens: 320 + Math.round(rnd(`cmp:${spec.name}`) * 900),
  createdAt: NOW - DAY * (60 - i * 2),
  origin: 'existing',
  demo: spec.demo
}));

/* ------------------------------------------------------------- memory */

const designPreset = BUILTIN_DESIGN_PRESETS.find((p) => p.id === 'dp_custom_premium')!;
const skillPreset = BUILTIN_SKILL_PRESETS.find((p) => p.id === 'sp_react_strict')!;

const PROJECT_MD = `# Nimbus Dashboard

## Goal
Give infrastructure teams one place to see spend, reliability and alert health across
every workspace they own, and to act on it without leaving the page.

## Target users
- Platform engineers who own the on-call rotation.
- Engineering managers accountable for monthly infrastructure spend.
- Finance partners who need exportable, auditable cost reports.

## Features (priority order)
1. Spend explorer with per-service and per-environment breakdown. (P0)
2. Reliability overview: SLO burn, incident timeline, error budget. (P0)
3. Alert rules with threshold preview before saving. (P1)
4. Scheduled reports and CSV/PDF export. (P1)
5. Team and permission management. (P2)
6. Integrations directory. (P2)

## Business rules
- Cost figures are always shown in the workspace currency, never converted client-side.
- A user may only see workspaces their membership grants; enforce server-side.
- Any destructive action requires typed confirmation.

## Non-goals
- No log search — that lives in the existing observability product.
- No mobile app; responsive down to 768px only.
- No in-app billing changes; deep-link to the billing portal instead.

## Constraints
- Must work against the v2 REST API; GraphQL is not available.
- Table views must stay usable at 10k rows.
`;

const ARCHITECTURE_MD = `# Architecture (auto-maintained by the Integration Agent)

## Layer map
\`\`\`
app/        router + shell
features/   one folder per product area, page + views + hooks + utils
components/ shared UI, registry-tracked
state/      session and cross-feature stores
lib/        api client, tokens, formatting
types/      domain + api contracts
\`\`\`

## Data flow
Route → feature page → feature query hook → \`lib/api\` → typed response → view components.
No component calls \`fetch\` directly. Mutations invalidate by feature-scoped cache keys.

## Key abstractions
- \`api\` — single fetch wrapper, normalises errors into \`ApiError\`.
- \`tokens\` — the only source of style values; components never hardcode.
- \`useSession\` — active workspace and permission checks.

## Recent decisions
- Filters live in the URL so every view is shareable. (task #148)
- Tables virtualise above 200 rows rather than paginating. (task #151)
`;

export function seedMemory(): Record<string, MemoryDoc[]> {
  const build = (kind: MemoryDoc['kind'], content: string, version: number): MemoryDoc => ({
    kind,
    content,
    version,
    hash: hash(content),
    tokenCount: estimateTokens(content),
    updatedAt: NOW - DAY * (kind === 'architecture' ? 0.4 : 6)
  });
  return {
    prj_nimbus: [
    build('project', PROJECT_MD, 4),
    build('design', designPresetToMarkdown(designPreset), 2),
    build('skill', skillPresetToMarkdown(skillPreset), 2),
    build('architecture', ARCHITECTURE_MD, 9)],

    prj_atlas: [
    build(
      'project',
      `# Atlas Marketing\n\n## Goal\nConvert platform-curious visitors into trials with a pricing page that survives\nfinance review.\n\n## Non-goals\n- No blog CMS migration in this phase.\n`,
      2
    ),
    build('design', designPresetToMarkdown(BUILTIN_DESIGN_PRESETS[4]), 1),
    build('skill', skillPresetToMarkdown(BUILTIN_SKILL_PRESETS[1]), 1),
    build('architecture', `# Architecture\n\nApp Router with route groups per audience.\n`, 2)],

    prj_orbit: [
    build('project', `# Orbit Mobile\n\nNot filled in yet.\n`, 1),
    build('design', designPresetToMarkdown(BUILTIN_DESIGN_PRESETS[0]), 1),
    build('skill', skillPresetToMarkdown(BUILTIN_SKILL_PRESETS[2]), 1),
    build('architecture', `# Architecture\n\nPending first indexed task.\n`, 1)]

  };
}

/* ------------------------------------------------------------ decisions */

export const DECISIONS: Decision[] = [
{
  id: 'dec_1',
  projectId: 'prj_nimbus',
  title: 'Filters serialise to the URL',
  rationale:
  'Shareable links were a stated requirement for finance reviews; URL state also survives reloads without a store.',
  alternatives: ['Store filters in Zustand only', 'Persist per-user server-side'],
  agent: 'programming',
  relatedFiles: ['src/features/usage/useUsageFilters.ts'],
  createdAt: NOW - DAY * 12
},
{
  id: 'dec_2',
  projectId: 'prj_nimbus',
  title: 'Virtualise tables above 200 rows',
  rationale:
  'Pagination broke the 10k-row scan requirement; virtualisation keeps one scroll context and preserves sort state.',
  alternatives: ['Server pagination', 'Infinite scroll with page markers'],
  agent: 'integration',
  relatedFiles: ['src/features/usage/UsageTable.tsx'],
  createdAt: NOW - DAY * 9
},
{
  id: 'dec_3',
  projectId: 'prj_nimbus',
  title: 'MetricCard owns its own sparkline',
  rationale:
  'Avoids a second chart wrapper for 40px sparklines and keeps the card a single token-driven unit.',
  alternatives: ['Reuse Chart with height=40', 'Separate Sparkline component'],
  agent: 'component',
  relatedFiles: ['src/components/data-display/MetricCard.tsx'],
  createdAt: NOW - DAY * 4
}];


/* ------------------------------------------------- history: tasks + usage */

const HISTORY: {
  mode: 'text' | 'component' | 'web';
  title: string;
  prompt: string;
  days: number;
}[] = [
{ mode: 'web', title: 'Spend explorer page', prompt: 'Build the spend explorer page with per-service breakdown, date range and export.', days: 18 },
{ mode: 'component', title: 'MetricCard with sparkline', prompt: 'Create a metric card with delta and sparkline that supports an alerting state.', days: 15 },
{ mode: 'text', title: 'Explain SLO burn rate maths', prompt: 'Explain SLO burn rate and how to pick alert windows.', days: 14 },
{ mode: 'component', title: 'Virtualised DataTable', prompt: 'Generate a virtualised data table with sorting and row selection.', days: 11 },
{ mode: 'web', title: 'Alert rules flow', prompt: 'Build alert rule creation with threshold preview before saving.', days: 8 },
{ mode: 'text', title: 'Draft release note', prompt: 'Draft a release note for the reliability overview launch.', days: 6 },
{ mode: 'component', title: 'FilterChip row', prompt: 'Create a removable filter chip with count badge.', days: 4 },
{ mode: 'web', title: 'Reports export screen', prompt: 'Add a scheduled reports screen with CSV and PDF export states.', days: 2 }];


const AGENT_SEQUENCE = {
  text: ['promptIntelligence'] as const,
  component: ['promptIntelligence', 'component', 'programming', 'integration'] as const,
  web: [
  'promptIntelligence',
  'planner',
  'design',
  'component',
  'programming',
  'integration',
  'qualityReview'] as
  const
};

/** Seeded history resolves through the live catalog by CAPABILITY CLASS, so no
 *  concrete model version string exists here. */
function seededModelFor(agent: string): string {
  return defaultModelForClass(AGENT_MODEL_CLASS[agent as AgentId] ?? 'balanced').id;
}

export const HISTORY_TASKS: Task[] = [];
export const HISTORY_USAGE: UsageEvent[] = [];

HISTORY.forEach((entry, index) => {
  const taskId = `task_seed_${index + 1}`;
  const createdAt = NOW - DAY * entry.days;
  let costCents = 0;
  let tokensIn = 0;
  let tokensOut = 0;

  AGENT_SEQUENCE[entry.mode].forEach((agent, stepIdx) => {
    const seed = `${taskId}:${agent}`;
    // later tasks trend cheaper: the cache and the router learn over the session
    const efficiency = 1 - index * 0.055;
    const tIn = Math.round((1400 + rnd(seed) * 5200) * efficiency);
    const tOut = Math.round((420 + rnd(`${seed}:out`) * 2100) * efficiency);
    const modelId = seededModelFor(agent);
    const cached = index > 3 && stepIdx === 0 ? Math.round(tIn * 0.6) : 0;
    const cost = computeCost(modelId, tIn - cached, tOut);
    costCents += cost;
    tokensIn += tIn;
    tokensOut += tOut;
    HISTORY_USAGE.push({
      id: `usage_${taskId}_${agent}`,
      projectId: 'prj_nimbus',
      taskId,
      mode: entry.mode,
      agent,
      modelId,
      tokensIn: tIn,
      tokensOut: tOut,
      cachedTokens: cached,
      costCents: cost,
      createdAt: createdAt + stepIdx * 42_000
    });
  });

  HISTORY_TASKS.push({
    id: taskId,
    projectId: 'prj_nimbus',
    mode: entry.mode,
    title: entry.title,
    prompt: entry.prompt,
    resolvedPrompt: entry.prompt,
    options: {},
    status: 'complete',
    costCents,
    tokensIn,
    tokensOut,
    createdAt
  });
});

export const SEED_CACHE_SAVINGS = {
  tokensSaved: HISTORY_USAGE.reduce((s, u) => s + u.cachedTokens, 0),
  costSavedCents: HISTORY_USAGE.reduce(
    (s, u) => s + computeCost(u.modelId, u.cachedTokens, 0),
    0
  )
};