import { AGENTS } from './agents';
import { titleCase, tokenizeWords } from './format';
import type {
  AgentId,
  ComponentEntry,
  Mode,
  PipelinePlan,
  QualityDial,
  QualityReport,
  TaskOptions } from
'./types';

/* -------------------------------------------------------------- naming */

const CATEGORY_SUFFIX: Record<string, string> = {
  Actions: 'Button',
  Forms: 'Field',
  'Data display': 'Table',
  Overlays: 'Dialog',
  Feedback: 'Banner',
  Navigation: 'Nav',
  Layout: 'Layout'
};

export function deriveComponentName(prompt: string, category?: string): string {
  const words = tokenizeWords(prompt).filter(
    (w) => !['component', 'react', 'tailwind', 'typescript', 'studio'].includes(w)
  );
  const core = words.slice(0, 2).map((w) => w[0].toUpperCase() + w.slice(1));
  if (core.length === 0) return 'GeneratedPanel';
  const name = core.join('');
  const suffix = category ? CATEGORY_SUFFIX[category] : undefined;
  if (suffix && !name.endsWith(suffix)) {
    return name.length > 14 ? name : `${name}${suffix}`;
  }
  return name;
}

export function deriveFeatureName(prompt: string): string {
  const words = tokenizeWords(prompt);
  return titleCase(words.slice(0, 3).join(' ')) || 'New Surface';
}

/* -------------------------------------------------------- text answers */

export function textAnswer(prompt: string, complexity: number): string {
  const subject = tokenizeWords(prompt).slice(0, 4).join(' ') || 'this';
  const short = complexity <= 2;
  const paragraphs: string[] = [];

  paragraphs.push(
    `**Short answer.** ${titleCase(subject)} comes down to three things: the constraint you are optimising for, the cost of being wrong, and how quickly you can reverse the decision.`
  );

  if (!short) {
    paragraphs.push(
      `**How to think about it.**\n1. Name the constraint explicitly — latency, spend, correctness or team velocity. Optimising two at once is how projects stall.\n2. Write down the failure mode you can tolerate. If the cheap path fails safely, take the cheap path.\n3. Pick the smallest reversible step that produces evidence, then re-evaluate with real numbers rather than intuition.`
    );
    paragraphs.push(
      `**Practical shape.** Start with the boring implementation, instrument it, and only escalate once the instrumentation says the boring version is the bottleneck. In most cases the escalation never becomes necessary, which is the entire point of measuring first.`
    );
  }

  paragraphs.push(
    short ?
    `Ask a follow-up if you want the longer version — this ran on the cheap tier because the question did not need reasoning depth.` :
    `**Watch out for:** decisions that look technical but are actually organisational. If two teams disagree on the constraint, no amount of engineering resolves it.`
  );

  return paragraphs.join('\n\n');
}

/* --------------------------------------------------------------- plans */

export function buildPlan(prompt: string, options: TaskOptions, estimateCents: number, estimateTokens: number): PipelinePlan {
  const feature = deriveFeatureName(prompt);
  const requested = (options.pages ?? '').
  split(',').
  map((p) => p.trim()).
  filter(Boolean);

  const defaults = ['Overview', 'Detail', 'Settings'];
  const names = (requested.length ? requested : defaults).slice(0, 5);

  const pages = names.map((name) => ({
    route: `/${name.toLowerCase().replace(/\s+/g, '-')}`,
    name,
    purpose:
    name.toLowerCase() === 'overview' ?
    `Answers "is ${feature.toLowerCase()} healthy?" in one screen, with drill-down affordances.` :
    `${name} surface for ${feature.toLowerCase()} — full states, keyboard-complete, responsive to 768px.`,
    components:
    name.toLowerCase() === 'overview' ?
    ['MetricCard', 'Chart', 'DataTable', 'Toolbar'] :
    ['Panel', 'TextField', 'DataTable', 'EmptyState']
  }));

  const depth = options.depth ?? 'mvp';
  const share: Record<AgentId, number> = {
    promptIntelligence: 0.04,
    planner: 0.08,
    design: 0.22,
    component: 0.28,
    programming: 0.24,
    integration: 0.09,
    qualityReview: 0.05,
    summarizer: 0,
    classifier: 0
  };

  const workBreakdown = (
  ['design', 'component', 'programming', 'integration', 'qualityReview'] as AgentId[]).
  map((agent) => ({
    agent,
    work:
    agent === 'design' ?
    `Layout system, hierarchy and motion spec for ${pages.length} route${pages.length === 1 ? '' : 's'}` :
    agent === 'component' ?
    `Shared UI first, then page-specific pieces; dedupe against ${'the registry'}` :
    agent === 'programming' ?
    'Routing, data layer, state, loading/error/empty states, metadata' :
    agent === 'integration' ?
    'Merge, resolve conflicts, enforce skill.md, emit file tree + diffs' :
    'Rubric scoring with a targeted fix list',
    estimateCents: estimateCents * share[agent]
  }));

  return {
    summary: `${feature} — ${pages.length} route${pages.length === 1 ? '' : 's'} at ${depth} depth, built on the existing registry and design tokens. Shared UI is generated once and reused across pages.`,
    pages,
    workBreakdown,
    estimateCents,
    estimateTokens
  };
}

export function clarifyQuestions(prompt: string): {question: string;options: string[];}[] {
  const feature = deriveFeatureName(prompt);
  return [
  {
    question: `Who is the primary user of ${feature.toLowerCase()}, and what decision are they making?`,
    options: ['Platform engineer triaging', 'Manager reviewing spend', 'Finance exporting reports']
  },
  {
    question: 'Does this read from the existing v2 API, or is the data shape new?',
    options: ['Existing endpoints', 'New endpoints — mock the shape', 'Mixed']
  },
  {
    question: 'How complete should the first pass be?',
    options: ['Concept — layout only', 'MVP — real states, mocked data', 'Production — full integration']
  }];

}

/* ------------------------------------------------------- agent outputs */

export interface AgentOutputContext {
  mode: Mode;
  prompt: string;
  options: TaskOptions;
  componentName: string;
  feature: string;
  plan?: PipelinePlan;
  nearest: ComponentEntry[];
  pass: number;
  fixes?: string[];
}

export function agentHeadline(agent: AgentId, ctx: AgentOutputContext): string {
  switch (agent) {
    case 'promptIntelligence':
      return ctx.mode === 'text' ?
      'Answered directly on the cheap tier' :
      `Extracted ${ctx.mode === 'component' ? '6' : '11'} requirements, 0 blocking ambiguities`;
    case 'planner':
      return `Planned ${ctx.plan?.pages.length ?? 3} routes and a 5-agent work breakdown`;
    case 'design':
      return `Layout system + motion spec for ${ctx.feature}`;
    case 'component':
      return ctx.mode === 'component' ?
      `Generated ${ctx.componentName} with ${3} variants` :
      `Derived component inventory — 4 reused, 3 new`;
    case 'programming':
      return ctx.pass > 1 ? 'Applied targeted fixes from Quality Review' : 'Wired routing, data layer and all states';
    case 'integration':
      return 'Merged outputs, resolved 1 registry conflict, updated architecture.md';
    case 'qualityReview':
      return ctx.pass > 1 ? 'Re-scored after fixes — passing' : 'Scored 7 dimensions';
    case 'summarizer':
      return 'Summarised changed files';
    default:
      return 'Classified complexity';
  }
}

export function agentOutput(agent: AgentId, ctx: AgentOutputContext): string {
  const def = AGENTS[agent];
  switch (agent) {
    case 'promptIntelligence':
      return JSON.stringify(
        {
          intent: ctx.mode === 'component' ? 'generate_component' : ctx.mode === 'web' ? 'build_feature' : 'answer',
          subject: ctx.feature,
          requirements: [
          'Match existing design tokens exactly — no literal style values',
          'Keyboard complete with visible focus',
          'Loading, empty and error states required',
          ctx.mode === 'component' ?
          `Extend registry conventions from ${ctx.nearest[0]?.name ?? 'Panel'}` :
          'Reuse registry components before writing new ones'],

          confidence: 0.91,
          ambiguities: []
        },
        null,
        2
      );
    case 'planner':
      return JSON.stringify(
        {
          routes: ctx.plan?.pages.map((p) => p.route) ?? [],
          informationArchitecture: ctx.plan?.pages.map((p) => ({ name: p.name, purpose: p.purpose })) ?? [],
          workBreakdown: ctx.plan?.workBreakdown.map((w) => ({ agent: w.agent, work: w.work })) ?? [],
          estimateCents: ctx.plan?.estimateCents ?? 0
        },
        null,
        2
      );
    case 'design':
      return JSON.stringify(
        {
          concept: `${ctx.feature} reads top-down: status first, then breakdown, then actions. Density is comfortable-compact so a full period fits without scrolling.`,
          layout: {
            grid: '12 column, 24px gutter, 1280px container',
            regions: ['summary strip', 'primary visualisation', 'detail table', 'contextual rail']
          },
          hierarchy: ['metric value', 'delta', 'series', 'row detail', 'secondary actions'],
          motion: {
            enter: '200ms cubic-bezier(0.32, 0.72, 0, 1)',
            stagger: '28ms per row, capped at 8 rows',
            numbers: 'animated counters, tabular numerals, no reflow'
          },
          tokens: ['color.surface', 'color.border', 'radius.lg', 'space.4', 'type.metric']
        },
        null,
        2
      );
    case 'component':
      return JSON.stringify(
        {
          inventory: ctx.mode === 'component' ?
          [{ name: ctx.componentName, status: 'new' }] :
          [
          { name: 'MetricCard', status: 'reused' },
          { name: 'DataTable', status: 'reused' },
          { name: 'Toolbar', status: 'reused' },
          { name: `${ctx.feature.replace(/\s+/g, '')}Summary`, status: 'new' },
          { name: `${ctx.feature.replace(/\s+/g, '')}Detail`, status: 'new' }],

          dedupe: ctx.nearest.slice(0, 2).map((c) => `${c.name} already covers ${c.category.toLowerCase()}`),
          tokensOnly: true
        },
        null,
        2
      );
    case 'programming':
      return JSON.stringify(
        {
          routing: ctx.plan?.pages.map((p) => `${p.route} → ${p.name}Page`) ?? [],
          dataLayer: 'Feature-scoped query hooks over lib/api with typed cache keys',
          state: 'URL for filters, store for selection, server cache for data',
          states: ['loading skeletons matching final geometry', 'empty with one primary action', 'error with retry'],
          metadata: 'Per-route title + description, canonical URL'
        },
        null,
        2
      );
    case 'integration':
      return JSON.stringify(
        {
          merged: true,
          conflicts: [
          {
            kind: 'registry',
            detail: `${ctx.nearest[0]?.name ?? 'Panel'} already provides this surface — extended instead of duplicating`,
            resolution: 'extend'
          }],

          architectureUpdated: true,
          decisions: 1
        },
        null,
        2
      );
    case 'qualityReview':
      return JSON.stringify({ scored: 7, passed: ctx.pass > 1, fixes: ctx.fixes ?? [] }, null, 2);
    default:
      return JSON.stringify({ role: def.role }, null, 2);
  }
}

/* ----------------------------------------------------------- artifacts */

export interface GeneratedFile {
  path: string;
  language: string;
  content: string;
  previousContent?: string;
  registryConflict?: string;
}

export function componentArtifacts(name: string, options: TaskOptions, nearest: ComponentEntry[]): GeneratedFile[] {
  const kebab = name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
  const variants = ['default', 'compact', 'emphasis'];

  const component = `import { forwardRef } from 'react';
import { cn } from '../../lib/cn';
import { tokens } from '../../lib/tokens';
import type { ${name}Props } from './${name}.types';

const variantClass: Record<NonNullable<${name}Props['variant']>, string> = {
  default: 'bg-[var(--surface)] border-[var(--border)]',
  compact: 'bg-[var(--surface)] border-[var(--border)] p-3',
  emphasis: 'bg-[var(--surface-raised)] border-[var(--primary)]'
};

/**
 * ${name} — generated by Component Studio.
 * Every style value resolves through a design token; no literals.
 */
export const ${name} = forwardRef<HTMLDivElement, ${name}Props>(function ${name}(
  { variant = 'default', label, description, loading = false, error, className, children, ...rest },
  ref
) {
  if (loading) {
    return (
      <div
        ref={ref}
        role="status"
        aria-busy="true"
        className={cn('rounded-[var(--radius)] border p-4', variantClass[variant], className)}
      >
        <div className="h-3 w-24 animate-pulse rounded-full bg-[var(--muted)]/30" />
        <div className="mt-3 h-6 w-40 animate-pulse rounded-md bg-[var(--muted)]/20" />
      </div>
    );
  }

  if (error) {
    return (
      <div
        ref={ref}
        role="alert"
        className={cn('rounded-[var(--radius)] border border-[var(--danger)] p-4', className)}
      >
        <p className="text-sm text-[var(--danger)]">{error}</p>
        <button type="button" className="mt-2 text-sm underline" onClick={rest.onRetry}>
          Try again
        </button>
      </div>
    );
  }

  return (
    <div
      ref={ref}
      className={cn(
        'rounded-[var(--radius)] border p-4 transition-colors',
        'focus-within:ring-2 focus-within:ring-[var(--ring)] focus-within:ring-offset-2',
        variantClass[variant],
        className
      )}
      style={{ transitionDuration: tokens.motion.micro }}
      {...rest}
    >
      {label ? (
        <p className="text-xs uppercase tracking-wide text-[var(--muted)]">{label}</p>
      ) : null}
      {description ? <p className="mt-1 text-sm text-[var(--muted)]">{description}</p> : null}
      <div className="mt-2">{children}</div>
    </div>
  );
});
`;

  const types = `import type { HTMLAttributes, ReactNode } from 'react';

export interface ${name}Props extends HTMLAttributes<HTMLDivElement> {
  /** Visual weight. */
  variant?: ${variants.map((v) => `'${v}'`).join(' | ')};
  /** Short eyebrow label. */
  label?: string;
  /** Supporting copy under the label. */
  description?: string;
  /** Renders the skeleton state; matches final layout geometry. */
  loading?: boolean;
  /** Renders the error state with a recovery action. */
  error?: string;
  /** Retry handler used by the error state. */
  onRetry?: () => void;
  children?: ReactNode;
}
`;

  const usage = `import { ${name} } from './${name}';

export function ${name}Example() {
  return (
    <div className="grid gap-3">
      <${name} label="${name}" description="Default variant">
        Content
      </${name}>
      <${name} variant="compact" label="Compact" />
      <${name} loading />
      <${name} error="Could not load this panel." onRetry={() => location.reload()} />
    </div>
  );
}
`;

  const story = `import type { Meta, StoryObj } from '@storybook/react';
import { ${name} } from './${name}';

const meta: Meta<typeof ${name}> = {
  title: '${options.category ?? 'Generated'}/${name}',
  component: ${name},
  parameters: { layout: 'centered' }
};
export default meta;

export const Default: StoryObj<typeof ${name}> = { args: { label: '${name}' } };
export const Loading: StoryObj<typeof ${name}> = { args: { loading: true } };
export const ErrorState: StoryObj<typeof ${name}> = { args: { error: 'Request failed' } };
`;

  const conflict = nearest[0] ?
  `${nearest[0].name} (${nearest[0].category}) covers ${nearest[0].variants.length} variants of this surface — ${name} extends its token contract rather than duplicating it.` :
  undefined;

  return [
  {
    path: `src/components/generated/${name}/${name}.tsx`,
    language: 'tsx',
    content: component,
    registryConflict: conflict
  },
  { path: `src/components/generated/${name}/${name}.types.ts`, language: 'ts', content: types },
  { path: `src/components/generated/${name}/${name}.example.tsx`, language: 'tsx', content: usage },
  { path: `src/components/generated/${name}/${name}.stories.tsx`, language: 'tsx', content: story },
  {
    path: `src/components/generated/${name}/index.ts`,
    language: 'ts',
    content: `export { ${name} } from './${name}';\nexport type { ${name}Props } from './${name}.types';\n`
  },
  {
    path: `registry/${kebab}.json`,
    language: 'json',
    content: JSON.stringify(
      {
        name,
        category: options.category ?? 'Generated',
        variants,
        a11y: options.a11y ?? 'AA',
        responsive: options.responsive ?? ['mobile', 'tablet', 'desktop'],
        tokensUsed: ['color.surface', 'color.border', 'radius.md', 'motion.micro', 'space.4']
      },
      null,
      2
    )
  }];

}

export function webArtifacts(plan: PipelinePlan, feature: string): GeneratedFile[] {
  const base = feature.replace(/\s+/g, '');
  const files: GeneratedFile[] = [];

  files.push({
    path: 'src/app/router.tsx',
    language: 'tsx',
    previousContent: `import { createBrowserRouter } from 'react-router-dom';
import { AppLayout } from './layout';

export const AppRouter = createBrowserRouter([
  { path: '/', element: <AppLayout /> }
]);
`,
    content: `import { createBrowserRouter } from 'react-router-dom';
import { AppLayout } from './layout';
${plan.pages.
    map((p) => `import { ${p.name.replace(/\s+/g, '')}Page } from '../features/${base.toLowerCase()}/${p.name.replace(/\s+/g, '')}Page';`).
    join('\n')}

export const AppRouter = createBrowserRouter([
  {
    path: '/',
    element: <AppLayout />,
    children: [
${plan.pages.
    map(
      (p) =>
      `      { path: '${p.route.slice(1)}', element: <${p.name.replace(/\s+/g, '')}Page />, handle: { title: '${p.name}' } }`
    ).
    join(',\n')}
    ]
  }
]);
`
  });

  for (const page of plan.pages) {
    const comp = page.name.replace(/\s+/g, '');
    files.push({
      path: `src/features/${base.toLowerCase()}/${comp}Page.tsx`,
      language: 'tsx',
      content: `import { use${comp}Query } from './use${comp}Query';
import { MetricCard } from '../../components/data-display/MetricCard';
import { DataTable } from '../../components/data-display/DataTable';
import { EmptyState } from '../../components/feedback/EmptyState';
import { Toolbar } from '../../components/navigation/Toolbar';

/** ${page.purpose} */
export function ${comp}Page() {
  const { data, isLoading, error, refetch } = use${comp}Query();

  if (error) {
    return (
      <EmptyState
        variant="error"
        title="We could not load ${page.name.toLowerCase()}"
        action={<button type="button" onClick={() => refetch()}>Retry</button>}
      />
    );
  }

  return (
    <main className="mx-auto w-full max-w-[var(--container)] px-6 py-5">
      <header className="mb-4 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">${page.name}</h1>
          <p className="mt-0.5 text-sm text-[var(--muted)]">${page.purpose}</p>
        </div>
        <Toolbar dense />
      </header>

      <section aria-label="Summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {(data?.metrics ?? []).map((metric) => (
          <MetricCard key={metric.id} label={metric.label} value={metric.value} delta={metric.delta} trend={metric.trend} />
        ))}
      </section>

      <section aria-label="Detail" className="mt-5">
        {isLoading ? (
          <div className="h-64 animate-pulse rounded-[var(--radius)] border border-[var(--border)]" />
        ) : data && data.rows.length > 0 ? (
          <DataTable columns={data.columns} rows={data.rows} />
        ) : (
          <EmptyState title="Nothing recorded for this period" action={<button type="button">Change range</button>} />
        )}
      </section>
    </main>
  );
}
`
    });
    files.push({
      path: `src/features/${base.toLowerCase()}/use${comp}Query.ts`,
      language: 'ts',
      content: `import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api';
import type { ${comp}Response } from '../../types/domain';

interface State {
  data?: ${comp}Response;
  isLoading: boolean;
  error?: string;
}

export function use${comp}Query() {
  const [state, setState] = useState<State>({ isLoading: true });

  const load = useCallback(async () => {
    setState({ isLoading: true });
    try {
      const data = await api.get<${comp}Response>('/v2/${base.toLowerCase()}/${page.route.slice(1) || 'overview'}');
      setState({ data, isLoading: false });
    } catch (cause) {
      setState({ isLoading: false, error: cause instanceof Error ? cause.message : 'Request failed' });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return { ...state, refetch: load };
}
`
    });
  }

  files.push({
    path: 'docs/architecture.md',
    language: 'md',
    content: `# Architecture (auto-maintained)

## Added by this task
${plan.pages.map((p) => `- \`${p.route}\` → \`${p.name.replace(/\s+/g, '')}Page\` (feature: ${base.toLowerCase()})`).join('\n')}

## Data flow
Route → feature page → \`use*Query\` hook → \`lib/api\` → typed response → registry components.

## Invariants held
- No component calls \`fetch\` directly.
- All style values resolve through \`lib/tokens\`.
- Every list renders loading, empty and error states.
`
  });

  return files;
}

/* ------------------------------------------------------ quality review */

const DIMENSIONS: {name: string;threshold: number;}[] = [
{ name: 'Type safety', threshold: 4 },
{ name: 'Design adherence', threshold: 4 },
{ name: 'Accessibility', threshold: 4 },
{ name: 'Architecture', threshold: 4 },
{ name: 'Reusability', threshold: 3 },
{ name: 'Performance', threshold: 3 },
{ name: 'Completeness', threshold: 4 }];


const NOTES: Record<string, [string, string]> = {
  'Type safety': ['No `any`, props exhaustive, discriminated unions on state.', 'Two props widened to `string` where a union exists.'],
  'Design adherence': ['100% token usage; spacing on the 4px scale.', 'Three literal pixel values found in the detail view.'],
  Accessibility: ['Roles, labels, focus order and contrast verified.', 'Table header lacks scope; focus ring missing on row action.'],
  Architecture: ['Matches skill.md layout; no cross-layer imports.', 'Query hook imported directly into a view component.'],
  Reusability: ['Reused four registry components; no duplication.', 'New card duplicates MetricCard behaviour.'],
  Performance: ['Client boundary minimal; memo where lists render.', 'Table re-renders on every filter keystroke.'],
  Completeness: ['Loading, empty, error and responsive states present.', 'Empty state missing on the detail table.']
};

export function qualityReport(pass: number, dial: QualityDial): QualityReport {
  const bonus = dial === 'maximum' ? 1 : dial === 'economy' ? -0.4 : 0;
  const dimensions = DIMENSIONS.map((d, i) => {
    // first pass fails two dimensions deterministically; second pass clears them
    const failing = pass === 1 && (i === 2 || i === 5);
    const score = Math.min(5, Math.round((failing ? d.threshold - 1 : d.threshold + 0.6) + bonus));
    return {
      name: d.name,
      score: Math.max(1, score),
      threshold: d.threshold,
      note: NOTES[d.name][failing ? 1 : 0]
    };
  });
  const failed = dimensions.filter((d) => d.score < d.threshold);
  return {
    pass,
    dimensions,
    passed: failed.length === 0,
    fixes: failed.map((d) => ({
      agent: d.name === 'Accessibility' ? 'component' : 'programming',
      issue: `${d.name}: ${d.note}`
    }))
  };
}

export function staticGates(pass: number): {name: string;passed: boolean;detail: string;}[] {
  return [
  { name: 'tsc --noEmit', passed: true, detail: '0 errors' },
  { name: 'eslint', passed: pass > 1, detail: pass > 1 ? '0 problems' : '2 warnings (jsx-a11y/scope, react-hooks/deps)' },
  { name: 'token-usage linter', passed: pass > 1, detail: pass > 1 ? 'all values tokenised' : '3 literal values' }];

}