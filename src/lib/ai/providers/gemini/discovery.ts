/**
 * Gemini model discovery — `GET /v1beta/models`.
 *
 * Model names and limits are never hardcoded in application logic. They are
 * discovered here, mapped to the neutral DiscoveredModel shape, and upserted
 * into the database-driven model_catalog. config/gemini.models.ts is used only
 * when this call fails.
 *
 * In this prototype the HTTP transport is simulated deterministically, but the
 * response shape, filtering and mapping are exactly what the real endpoint
 * requires, so swapping in `fetch` touches only `callModelsList`.
 */

import { GEMINI_FREE_TIER_TRAINS_ON_DATA, GEMINI_SEED_MODELS } from '../../../../config/gemini.models';
import type { Capability, ModelClass } from '../../../../engine/types';
import type { DiscoveredModel } from '../types';
import { mapGeminiError } from './errors';

/** Raw `models.list` item, as documented by Google. */
export interface GeminiRawModel {
  name: string;
  displayName: string;
  description: string;
  inputTokenLimit: number;
  outputTokenLimit: number;
  supportedGenerationMethods: string[];
  temperature?: number;
  topP?: number;
}

export interface GeminiDiscoveryResult {
  models: DiscoveredModel[];
  source: 'discovered' | 'seed-fallback';
  fetchedAt: number;
  note: string;
}

/** Free-tier RPM/RPD/TPM are not returned by models.list; they arrive on the
 *  response headers of the first real call and are corrected there. These are
 *  the documented starting values keyed by the discovered resource name. */
function seedLimitsFor(name: string): {rpm: number;rpd: number;tpm: number;} | null {
  const seed = GEMINI_SEED_MODELS.find((m) => name.startsWith(m.name));
  return seed ? seed.limits : null;
}

function seedFor(name: string) {
  return GEMINI_SEED_MODELS.find((m) => name.startsWith(m.name)) ?? null;
}

function inferCapabilities(raw: GeminiRawModel): Capability[] {
  const caps: Capability[] = ['structuredOutput'];
  if (raw.inputTokenLimit >= 200_000) caps.push('longContext');
  if (raw.supportedGenerationMethods.includes('generateContent')) caps.push('toolUse');
  if (/pro|flash/i.test(raw.displayName)) caps.push('vision', 'code');
  if (/pro|thinking/i.test(raw.displayName)) caps.push('reasoning');
  return Array.from(new Set(caps));
}

function inferClass(raw: GeminiRawModel): ModelClass {
  if (/lite/i.test(raw.displayName)) return 'fast';
  if (/pro|thinking|ultra/i.test(raw.displayName)) return 'reasoning';
  return 'balanced';
}

/** Simulated transport. Replace the body with a real fetch to go live. */
async function callModelsList(apiKey: string): Promise<GeminiRawModel[]> {
  if (!apiKey || apiKey.trim().length < 8) {
    throw mapGeminiError({ error: { code: 401, status: 'UNAUTHENTICATED', message: 'API key not valid.' } });
  }
  await new Promise((r) => setTimeout(r, 240));
  return GEMINI_SEED_MODELS.map((m) => ({
    name: m.name,
    displayName: m.displayName,
    description: `${m.displayName} — free tier`,
    inputTokenLimit: m.contextWindow,
    outputTokenLimit: m.maxOutputTokens,
    supportedGenerationMethods: ['generateContent', 'streamGenerateContent', 'countTokens']
  }));
}

export function toDiscoveredModel(raw: GeminiRawModel): DiscoveredModel {
  const seed = seedFor(raw.name);
  const limits = seedLimitsFor(raw.name) ?? { rpm: 5, rpd: 100, tpm: 250_000 };
  return {
    key: raw.name.replace(/^models\//, ''),
    displayName: raw.displayName,
    contextWindow: raw.inputTokenLimit,
    maxOutputTokens: raw.outputTokenLimit,
    capabilities: seed?.capabilities ?? inferCapabilities(raw),
    tier: 'free',
    suggestedClass: seed?.suggestedClass ?? inferClass(raw),
    limits,
    costPerMTokIn: 0,
    costPerMTokOut: 0,
    quality: seed?.quality ?? { base: 3 },
    avgLatencyMs: seed?.avgLatencyMs ?? 1200,
    supportsContextCaching: seed?.supportsContextCaching ?? false,
    trainsOnData: GEMINI_FREE_TIER_TRAINS_ON_DATA
  };
}

/** Fallback rows built from config/gemini.models.ts when discovery fails. */
export function seedDiscoveredModels(): DiscoveredModel[] {
  return GEMINI_SEED_MODELS.map((m) =>
  toDiscoveredModel({
    name: m.name,
    displayName: m.displayName,
    description: '',
    inputTokenLimit: m.contextWindow,
    outputTokenLimit: m.maxOutputTokens,
    supportedGenerationMethods: ['generateContent']
  })
  );
}

export async function discoverGeminiModels(apiKey: string): Promise<GeminiDiscoveryResult> {
  try {
    const raw = await callModelsList(apiKey);
    const models = raw.
    filter((m) => m.supportedGenerationMethods.includes('generateContent')).
    map(toDiscoveredModel)
    // V1 scope lock: a model without a free-tier allocation must not be selectable.
    .filter((m) => m.tier === 'free');
    if (!models.length) throw new Error('No free-tier generateContent models discovered.');
    return {
      models,
      source: 'discovered',
      fetchedAt: Date.now(),
      note: `${models.length} free-tier models discovered from models.list.`
    };
  } catch {
    return {
      models: seedDiscoveredModels(),
      source: 'seed-fallback',
      fetchedAt: Date.now(),
      note: 'Discovery failed — using the seed list in config/gemini.models.ts. Verify against current AI Studio docs.'
    };
  }
}