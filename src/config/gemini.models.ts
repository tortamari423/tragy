/**
 * config/gemini.models.ts
 *
 * THE ONLY PLACE IN APPLICATION CODE WHERE A CONCRETE GEMINI MODEL VERSION
 * STRING MAY APPEAR. Everything else resolves models through the database-
 * driven `model_catalog` by CAPABILITY CLASS (class:fast / class:balanced /
 * class:reasoning).
 *
 * ⚠️  VERIFY AGAINST THE CURRENT GOOGLE AI STUDIO DOCS BEFORE RELYING ON THESE.
 *     Free-tier model names, context windows and rate limits change frequently.
 *     This list is a FALLBACK SEED ONLY — it is used exclusively when the live
 *     `models.list` discovery call fails. On a healthy boot the catalog is
 *     replaced entirely by what the API reports.
 *
 *     Source of truth: https://ai.google.dev/gemini-api/docs/models
 *                      https://ai.google.dev/gemini-api/docs/rate-limits
 */

import type { Capability, ModelClass } from '../engine/types';

export interface GeminiSeedModel {
  /** API resource name as returned by models.list */
  name: string;
  displayName: string;
  contextWindow: number;
  maxOutputTokens: number;
  capabilities: Capability[];
  /** Capability class this model fills when discovery is unavailable. */
  suggestedClass: ModelClass;
  /** Free-tier limits — requests/min, requests/day, tokens/min. */
  limits: {rpm: number;rpd: number;tpm: number;};
  /** Free tier only. A model without a free allocation must never be seeded. */
  freeTier: true;
  /** Relative role quality, 1–5. Used by the router's quality floor. */
  quality: Record<string, number> & {base: number;};
  avgLatencyMs: number;
  supportsContextCaching: boolean;
}

/** Verify against current AI Studio docs. Fallback only. */
export const GEMINI_SEED_MODELS: GeminiSeedModel[] = [
{
  name: 'models/gemini-2.5-flash-lite',
  displayName: 'Gemini 2.5 Flash Lite',
  contextWindow: 1_000_000,
  maxOutputTokens: 65_536,
  capabilities: ['longContext', 'structuredOutput', 'toolUse', 'vision'],
  suggestedClass: 'fast',
  limits: { rpm: 15, rpd: 1000, tpm: 250_000 },
  freeTier: true,
  quality: { base: 2, classifier: 4, summarizer: 4, promptIntelligence: 2 },
  avgLatencyMs: 620,
  supportsContextCaching: true
},
{
  name: 'models/gemini-2.0-flash-lite',
  displayName: 'Gemini 2.0 Flash Lite',
  contextWindow: 1_000_000,
  maxOutputTokens: 8_192,
  capabilities: ['longContext', 'structuredOutput'],
  suggestedClass: 'fast',
  limits: { rpm: 30, rpd: 200, tpm: 1_000_000 },
  freeTier: true,
  quality: { base: 2, classifier: 3, summarizer: 3 },
  avgLatencyMs: 540,
  supportsContextCaching: false
},
{
  name: 'models/gemini-2.5-flash',
  displayName: 'Gemini 2.5 Flash',
  contextWindow: 1_000_000,
  maxOutputTokens: 65_536,
  capabilities: ['longContext', 'structuredOutput', 'toolUse', 'vision', 'code'],
  suggestedClass: 'balanced',
  limits: { rpm: 10, rpd: 250, tpm: 250_000 },
  freeTier: true,
  quality: {
    base: 4,
    promptIntelligence: 4,
    planner: 4,
    component: 4,
    integration: 4,
    summarizer: 5,
    classifier: 5
  },
  avgLatencyMs: 980,
  supportsContextCaching: true
},
{
  name: 'models/gemini-2.5-pro',
  displayName: 'Gemini 2.5 Pro',
  contextWindow: 1_048_576,
  maxOutputTokens: 65_536,
  capabilities: ['longContext', 'structuredOutput', 'toolUse', 'vision', 'code', 'reasoning'],
  suggestedClass: 'reasoning',
  limits: { rpm: 5, rpd: 100, tpm: 250_000 },
  freeTier: true,
  quality: {
    base: 5,
    planner: 5,
    design: 5,
    programming: 5,
    qualityReview: 5,
    component: 5
  },
  avgLatencyMs: 3200,
  supportsContextCaching: true
}];


/** Free tier is $0.00. Kept explicit so the cost columns stay honest, not hidden. */
export const GEMINI_FREE_TIER_COST_PER_MTOK = { input: 0, output: 0 } as const;

/**
 * Google states that free-tier inputs and outputs may be used to improve their
 * products. This flag drives the mandatory onboarding disclosure and the
 * persistent FREE TIER badge.
 */
export const GEMINI_FREE_TIER_TRAINS_ON_DATA = true;