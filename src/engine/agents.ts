import type { AgentDefinition, AgentId, Mode } from './types';

export const AGENTS: Record<AgentId, AgentDefinition> = {
  promptIntelligence: {
    id: 'promptIntelligence',
    name: 'Prompt Intelligence',
    role: 'Extracts requirements, resolves ambiguity, stops and asks when confidence is low.',
    internal: false,
    requiredCapabilities: ['structuredOutput'],
    qualityFloor: 3,
    accent: 'var(--chart-2)',
    contextPolicy: {
      tierADocs: ['project'],
      tierBDocs: [],
      needsSource: false,
      tokenBudget: 2400
    }
  },
  planner: {
    id: 'planner',
    name: 'Planner',
    role: 'Produces route map, information architecture, work breakdown and cost estimate.',
    internal: false,
    requiredCapabilities: ['structuredOutput', 'reasoning'],
    qualityFloor: 4,
    accent: 'var(--chart-1)',
    contextPolicy: {
      tierADocs: ['project'],
      tierBDocs: ['architecture'],
      needsSource: false,
      tokenBudget: 4200
    }
  },
  design: {
    id: 'design',
    name: 'Design',
    role: 'Owns UX concept, layout system, hierarchy and motion spec as structured data.',
    internal: false,
    requiredCapabilities: ['structuredOutput'],
    qualityFloor: 4,
    accent: 'var(--mode-web)',
    contextPolicy: {
      tierADocs: ['project'],
      tierBDocs: ['design'],
      needsSource: false,
      tokenBudget: 5200
    }
  },
  component: {
    id: 'component',
    name: 'Component',
    role: 'Derives the component inventory and writes components against design tokens.',
    internal: false,
    requiredCapabilities: ['code', 'structuredOutput'],
    qualityFloor: 4,
    accent: 'var(--mode-component)',
    contextPolicy: {
      tierADocs: ['project', 'design'],
      tierBDocs: ['skill'],
      needsSource: true,
      tokenBudget: 6800
    }
  },
  programming: {
    id: 'programming',
    name: 'Programming',
    role: 'Types, routing, data layer, state, loading/error states, performance and SEO.',
    internal: false,
    requiredCapabilities: ['code', 'structuredOutput'],
    qualityFloor: 4,
    accent: 'var(--chart-4)',
    contextPolicy: {
      tierADocs: ['project'],
      tierBDocs: ['skill', 'architecture'],
      needsSource: true,
      tokenBudget: 7400
    }
  },
  integration: {
    id: 'integration',
    name: 'Integration',
    role: 'Merges agent outputs, resolves registry conflicts, maintains architecture.md.',
    internal: false,
    requiredCapabilities: ['structuredOutput', 'code'],
    qualityFloor: 4,
    accent: 'var(--chart-5)',
    contextPolicy: {
      tierADocs: ['project', 'skill'],
      tierBDocs: ['architecture'],
      needsSource: true,
      tokenBudget: 5600
    }
  },
  qualityReview: {
    id: 'qualityReview',
    name: 'Quality Review',
    role: 'Scores the rubric, emits a targeted fix list, blocks delivery below threshold.',
    internal: false,
    requiredCapabilities: ['reasoning', 'structuredOutput'],
    qualityFloor: 4,
    accent: 'var(--success)',
    contextPolicy: {
      tierADocs: ['project', 'design', 'skill'],
      tierBDocs: [],
      needsSource: true,
      tokenBudget: 4800
    }
  },
  summarizer: {
    id: 'summarizer',
    name: 'Summarizer',
    role: 'Internal. Two-sentence file summaries, cached by content hash.',
    internal: true,
    requiredCapabilities: ['structuredOutput'],
    qualityFloor: 2,
    accent: 'var(--text-tertiary)',
    contextPolicy: { tierADocs: [], tierBDocs: [], needsSource: true, tokenBudget: 1200 }
  },
  classifier: {
    id: 'classifier',
    name: 'Classifier',
    role: 'Internal. Complexity classification when the local heuristic is unsure.',
    internal: true,
    requiredCapabilities: ['structuredOutput'],
    qualityFloor: 2,
    accent: 'var(--text-tertiary)',
    contextPolicy: { tierADocs: [], tierBDocs: [], needsSource: false, tokenBudget: 600 }
  }
};

export const AGENT_LIST = Object.values(AGENTS);

export interface PipelineTemplate {
  id: string;
  name: string;
  mode: Mode;
  description: string;
  /** ordered steps; dependsOn drives the DAG view and parallel execution */
  steps: {agent: AgentId;dependsOn: AgentId[];}[];
}

/** The mode's allow-list is data the engine reads — Text Intelligence
 *  structurally cannot fire a design/component/programming agent. */
export const PIPELINE_TEMPLATES: Record<Mode, PipelineTemplate> = {
  text: {
    id: 'text-single',
    name: 'Single-step answer',
    mode: 'text',
    description: 'One cheap-tier call. No project code, no code-writing agents.',
    steps: [{ agent: 'promptIntelligence', dependsOn: [] }]
  },
  component: {
    id: 'component-studio',
    name: 'Component pipeline',
    mode: 'component',
    description: 'Prompt Intelligence → Component → Programming → Integration.',
    steps: [
    { agent: 'promptIntelligence', dependsOn: [] },
    { agent: 'component', dependsOn: ['promptIntelligence'] },
    { agent: 'programming', dependsOn: ['component'] },
    { agent: 'integration', dependsOn: ['programming'] }]

  },
  web: {
    id: 'web-full',
    name: 'Full web pipeline',
    mode: 'web',
    description: 'Seven agents with a clarify gate and a plan approval gate.',
    steps: [
    { agent: 'promptIntelligence', dependsOn: [] },
    { agent: 'planner', dependsOn: ['promptIntelligence'] },
    { agent: 'design', dependsOn: ['planner'] },
    { agent: 'component', dependsOn: ['design'] },
    { agent: 'programming', dependsOn: ['design'] },
    { agent: 'integration', dependsOn: ['component', 'programming'] },
    { agent: 'qualityReview', dependsOn: ['integration'] }]

  }
};

export const MODE_AGENT_ALLOWLIST: Record<Mode, AgentId[]> = {
  text: ['promptIntelligence', 'classifier'],
  component: ['promptIntelligence', 'component', 'programming', 'integration', 'classifier'],
  web: [
  'promptIntelligence',
  'planner',
  'design',
  'component',
  'programming',
  'integration',
  'qualityReview',
  'summarizer',
  'classifier']

};

export function assertAgentAllowed(mode: Mode, agent: AgentId): void {
  if (!MODE_AGENT_ALLOWLIST[mode].includes(agent)) {
    throw new Error(`Agent "${agent}" is not permitted in ${mode} mode`);
  }
}

export const MODE_META: Record<
  Mode,
  {label: string;short: string;accentVar: string;description: string;shortcut: string;}> =
{
  text: {
    label: 'Text Intelligence',
    short: 'Text',
    accentVar: 'var(--mode-text)',
    description: 'Single cheap-tier answer. No project code leaves the workspace.',
    shortcut: '⌘1'
  },
  component: {
    label: 'Component Studio',
    short: 'Component',
    accentVar: 'var(--mode-component)',
    description: 'Four agents over a tight slice: tokens, nearest components, rules.',
    shortcut: '⌘2'
  },
  web: {
    label: 'Web Design Studio',
    short: 'Web Design',
    accentVar: 'var(--mode-web)',
    description: 'Seven agents, plan approval gate, quality review loop.',
    shortcut: '⌘3'
  }
};