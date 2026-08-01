/**
 * The adapter registry — the ONLY module that knows which provider folders
 * exist. Adding a provider in V2 means adding one import and one entry here,
 * plus catalog rows. See docs/adding-a-provider.md.
 */

import { geminiAdapter } from './providers/gemini/adapter';
import { mockAdapter } from './providers/mock/adapter';
import type { ProviderAdapter } from './providers/types';

/** Providers the router may route to. V1: Gemini only. */
export const ROUTABLE_PROVIDER_IDS = ['gemini'] as const;

/** Every registered adapter, including non-routable test doubles. */
export const ADAPTERS: Record<string, ProviderAdapter> = {
  gemini: geminiAdapter,
  mock: mockAdapter
};

export function getAdapter(id: string): ProviderAdapter {
  const adapter = ADAPTERS[id];
  if (!adapter) throw new Error(`No provider adapter registered for "${id}"`);
  return adapter;
}

export function routableAdapters(): ProviderAdapter[] {
  return ROUTABLE_PROVIDER_IDS.map((id) => ADAPTERS[id]);
}

export const PROVIDER_LABEL: Record<string, string> = {
  gemini: 'Google Gemini',
  mock: 'Mock provider'
};