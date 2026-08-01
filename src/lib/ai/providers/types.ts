/**
 * lib/ai/providers/types.ts
 *
 * The NEUTRAL provider contract. Nothing in this file — no type, no field
 * name, no error code — may be provider-specific. Agents, the router, the
 * cache, the context engine and every UI surface consume only these types.
 *
 * V1 ships exactly one implementation (GeminiAdapter) plus a MockAdapter used
 * to prove the extension path. Adding a provider in V2 must mean: one new
 * folder under lib/ai/providers/<id>/ + catalog rows. Nothing else.
 */

import type { Capability, ModelClass, ModelTier } from '../../../engine/types';

/* ------------------------------------------------------------------ errors */

export type ProviderErrorKind =
'auth' |
'rate_limit' |
'quota_exhausted' |
'safety_blocked' |
'overloaded' |
'invalid_request' |
'context_overflow' |
'parse_failure' |
'cancelled' |
'network' |
'unknown';

export interface ProviderErrorInit {
  kind: ProviderErrorKind;
  message: string;
  retryable: boolean;
  /** Honour this before retrying, when the provider reported one. */
  retryAfterMs?: number;
  /** Set for `safety_blocked` — the category the provider named. */
  blockReason?: string;
  /** When the current quota window resets. Set for `quota_exhausted`. */
  resetAt?: number;
  /** Opaque provider-side code, for logs only. Never branched on outside the adapter. */
  providerCode?: string;
}

export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
  readonly blockReason?: string;
  readonly resetAt?: number;
  readonly providerCode?: string;

  constructor(init: ProviderErrorInit) {
    super(init.message);
    this.name = 'ProviderError';
    this.kind = init.kind;
    this.retryable = init.retryable;
    this.retryAfterMs = init.retryAfterMs;
    this.blockReason = init.blockReason;
    this.resetAt = init.resetAt;
    this.providerCode = init.providerCode;
  }
}

export const ERROR_KIND_LABEL: Record<ProviderErrorKind, string> = {
  auth: 'Invalid key',
  rate_limit: 'Rate limited',
  quota_exhausted: 'Quota exhausted',
  safety_blocked: 'Safety blocked',
  overloaded: 'Provider busy',
  invalid_request: 'Invalid request',
  context_overflow: 'Context too large',
  parse_failure: 'Structured output invalid',
  cancelled: 'Cancelled',
  network: 'Network error',
  unknown: 'Unknown error'
};

/* ----------------------------------------------------------------- request */

export type NeutralRole = 'system' | 'user' | 'assistant' | 'tool';

export interface NeutralMessage {
  role: NeutralRole;
  content: string;
  /** Present on role: 'tool' — which tool produced this content. */
  toolName?: string;
}

export interface ToolSpec {
  name: string;
  description: string;
  /** JSON Schema for the tool arguments. */
  parameters: Record<string, unknown>;
}

/**
 * Deterministic fault injection, used by the contract suite and the Doctor to
 * exercise the error-mapping surface. Adapters must honour it; it is neutral
 * on purpose so every provider is tested the same way.
 */
export type FaultInjection =
'none' |
'auth' |
'rate_limit' |
'quota_exhausted' |
'safety_blocked' |
'overloaded' |
'malformed_json';

export interface GenerateRequest {
  /** Catalog `modelKey` — resolved from a capability class by the router. */
  modelKey: string;
  messages: NeutralMessage[];
  /** When set, the adapter must use the provider's native JSON-schema mode. */
  jsonSchema?: Record<string, unknown>;
  tools?: ToolSpec[];
  maxOutputTokens?: number;
  temperature?: number;
  /**
   * Number of leading tokens that are stable across calls. Adapters that
   * support prefix/context caching should mark exactly this span cacheable.
   */
  cacheablePrefixTokens?: number;
  signal?: AbortSignal;
  faultInjection?: FaultInjection;
}

/* ------------------------------------------------------------------ result */

export interface Usage {
  tokensIn: number;
  tokensOut: number;
  /** Tokens served from the provider's own context cache — billed/counted once. */
  cachedTokens: number;
}

export interface ToolCall {
  name: string;
  args: Record<string, unknown>;
}

export type FinishReason = 'stop' | 'length' | 'tool_calls' | 'safety' | 'cancelled';

export interface GenerateResult {
  text: string;
  /** Parsed structured output when `jsonSchema` was requested. */
  json?: unknown;
  toolCalls: ToolCall[];
  usage: Usage;
  finishReason: FinishReason;
  /** The concrete model that actually served the call. Always recorded. */
  servedByModelKey: string;
  latencyMs: number;
  ttftMs: number;
}

export type StreamChunk =
{type: 'text';delta: string;} |
{type: 'tool_call';call: ToolCall;} |
{type: 'usage';usage: Usage;} |
{type: 'done';result: GenerateResult;};

/* --------------------------------------------------------------- discovery */

export interface DiscoveredModel {
  /** Provider-scoped identifier, e.g. the API resource name minus the prefix. */
  key: string;
  displayName: string;
  contextWindow: number;
  maxOutputTokens: number;
  capabilities: Capability[];
  tier: ModelTier;
  suggestedClass: ModelClass;
  limits: {rpm: number;rpd: number;tpm: number;};
  costPerMTokIn: number;
  costPerMTokOut: number;
  quality: Record<string, number> & {base: number;};
  avgLatencyMs: number;
  supportsContextCaching: boolean;
  /** Provider may use requests on this model to improve its products. */
  trainsOnData: boolean;
}

export interface KeyValidation {
  valid: boolean;
  label: string;
  detail: string;
  /** Last four characters, for display. Never the whole key. */
  last4: string;
  trainsOnData: boolean;
}

/* ------------------------------------------------------------------ adapter */

export interface ProviderAdapter {
  readonly id: string;
  readonly label: string;
  /** Human-readable note shown on the provider card. */
  readonly note: string;

  validateKey(key: string): Promise<KeyValidation>;

  /** Live discovery. Must never return a model the caller cannot actually use. */
  listModels(key: string): Promise<DiscoveredModel[]>;

  generate(request: GenerateRequest): Promise<GenerateResult>;

  stream(request: GenerateRequest): AsyncIterable<StreamChunk>;

  /** Map anything the transport throws into a neutral ProviderError. */
  mapError(raw: unknown): ProviderError;
}