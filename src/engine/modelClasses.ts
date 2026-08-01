import type { AgentId, ModelClass } from './types';

/**
 * Capability classes. Agents are assigned a CLASS, never a model name, so a
 * catalog refresh can swap the concrete model underneath without touching
 * agent code.
 */
export const MODEL_CLASSES: ModelClass[] = ['fast', 'balanced', 'reasoning'];

export const CLASS_META: Record<
  ModelClass,
  {id: ModelClass;token: string;label: string;description: string;accent: string;rank: number;}> =
{
  fast: {
    id: 'fast',
    token: 'class:fast',
    label: 'Fast',
    description: 'Smallest free Flash-Lite-class model. Highest quota headroom.',
    accent: 'var(--chart-3)',
    rank: 1
  },
  balanced: {
    id: 'balanced',
    token: 'class:balanced',
    label: 'Balanced',
    description: 'Standard free Flash-class model. Default working horse.',
    accent: 'var(--chart-2)',
    rank: 2
  },
  reasoning: {
    id: 'reasoning',
    token: 'class:reasoning',
    label: 'Reasoning',
    description: 'Largest free context with thinking support. Scarcest quota.',
    accent: 'var(--chart-1)',
    rank: 3
  }
};

/** V1 agent → class assignment. Fixed by the scope-lock addendum. */
export const AGENT_MODEL_CLASS: Record<AgentId, ModelClass> = {
  classifier: 'fast',
  summarizer: 'fast',
  promptIntelligence: 'balanced',
  planner: 'balanced',
  design: 'reasoning',
  /** escalates to reasoning on a QA failure */
  component: 'balanced',
  programming: 'reasoning',
  integration: 'balanced',
  /** must differ from the model under review */
  qualityReview: 'reasoning'
};

export function escalateClass(current: ModelClass): ModelClass {
  if (current === 'fast') return 'balanced';
  return 'reasoning';
}

export function downgradeClass(current: ModelClass): ModelClass {
  if (current === 'reasoning') return 'balanced';
  return 'fast';
}

export function classRank(cls: ModelClass): number {
  return CLASS_META[cls].rank;
}