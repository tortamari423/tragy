/**
 * Gemini-specific error mapping. Every Google status code, block reason and
 * SDK shape stops here — callers only ever see a neutral ProviderError.
 */

import { ProviderError } from '../types';
import type { ProviderErrorKind } from '../types';

/** Raw shape returned by the Gemini REST API on failure. */
export interface GeminiApiError {
  error?: {
    code?: number;
    status?: string;
    message?: string;
    details?: {retryDelay?: string;reason?: string;}[];
  };
  /** Non-error responses can still be blocked. */
  promptFeedback?: {blockReason?: string;};
  candidates?: {finishReason?: string;safetyRatings?: {category: string;probability: string;}[];}[];
}

const STATUS_TO_KIND: Record<string, ProviderErrorKind> = {
  UNAUTHENTICATED: 'auth',
  PERMISSION_DENIED: 'auth',
  RESOURCE_EXHAUSTED: 'rate_limit',
  INVALID_ARGUMENT: 'invalid_request',
  FAILED_PRECONDITION: 'invalid_request',
  UNAVAILABLE: 'overloaded',
  DEADLINE_EXCEEDED: 'overloaded',
  INTERNAL: 'overloaded',
  ABORTED: 'cancelled'
};

const HTTP_TO_KIND: Record<number, ProviderErrorKind> = {
  400: 'invalid_request',
  401: 'auth',
  403: 'auth',
  429: 'rate_limit',
  500: 'overloaded',
  503: 'overloaded',
  504: 'overloaded'
};

/** Gemini reports the RetryInfo duration as e.g. "23s". */
function parseRetryDelay(raw?: string): number | undefined {
  if (!raw) return undefined;
  const match = /^(\d+(?:\.\d+)?)s$/.exec(raw.trim());
  return match ? Math.round(Number(match[1]) * 1000) : undefined;
}

/**
 * A daily-quota exhaustion and a per-minute burst both arrive as
 * RESOURCE_EXHAUSTED. The `reason` detail is what separates them.
 */
function isDailyQuota(payload: GeminiApiError): boolean {
  const reason = payload.error?.details?.find((d) => d.reason)?.reason ?? '';
  const message = payload.error?.message ?? '';
  return /per_day|PerDay|daily/i.test(`${reason} ${message}`);
}

export const GEMINI_BLOCK_REASON_LABEL: Record<string, string> = {
  SAFETY: 'Safety filters',
  BLOCKLIST: 'Terminology blocklist',
  PROHIBITED_CONTENT: 'Prohibited content',
  OTHER: 'Unspecified filter',
  HARM_CATEGORY_DANGEROUS_CONTENT: 'Dangerous content',
  HARM_CATEGORY_HARASSMENT: 'Harassment',
  HARM_CATEGORY_HATE_SPEECH: 'Hate speech',
  HARM_CATEGORY_SEXUALLY_EXPLICIT: 'Sexually explicit'
};

export function mapGeminiError(raw: unknown): ProviderError {
  if (raw instanceof ProviderError) return raw;

  if (raw instanceof DOMException && raw.name === 'AbortError') {
    return new ProviderError({
      kind: 'cancelled',
      message: 'Request cancelled before completion.',
      retryable: false
    });
  }

  if (raw instanceof TypeError) {
    return new ProviderError({
      kind: 'network',
      message: 'Could not reach the Gemini endpoint.',
      retryable: true
    });
  }

  const payload = (raw ?? {}) as GeminiApiError;

  // A 200 response can still be a safety block.
  const blockReason =
  payload.promptFeedback?.blockReason ?? (
  payload.candidates?.[0]?.finishReason === 'SAFETY' ? 'SAFETY' : undefined);
  if (blockReason) {
    return new ProviderError({
      kind: 'safety_blocked',
      message: `Gemini blocked this response (${
      GEMINI_BLOCK_REASON_LABEL[blockReason] ?? blockReason}). This is a content filter, not a model failure.`,

      retryable: true,
      blockReason: GEMINI_BLOCK_REASON_LABEL[blockReason] ?? blockReason,
      providerCode: blockReason
    });
  }

  const status = payload.error?.status ?? '';
  const code = payload.error?.code ?? 0;
  let kind: ProviderErrorKind = STATUS_TO_KIND[status] ?? HTTP_TO_KIND[code] ?? 'unknown';

  const retryAfterMs = parseRetryDelay(payload.error?.details?.find((d) => d.retryDelay)?.retryDelay);

  if (kind === 'rate_limit' && isDailyQuota(payload)) kind = 'quota_exhausted';

  if (kind === 'invalid_request' && /token count|too long|exceeds/i.test(payload.error?.message ?? '')) {
    kind = 'context_overflow';
  }

  const message =
  kind === 'quota_exhausted' ?
  'Daily free-tier request quota is exhausted for this model and key.' :
  kind === 'rate_limit' ?
  'Per-minute free-tier rate limit hit.' :
  kind === 'auth' ?
  'The Gemini API key was rejected. Re-validate it in Settings → Providers.' :
  kind === 'overloaded' ?
  'Gemini is busy right now. Retrying with backoff.' :
  payload.error?.message ?? 'Unexpected Gemini error.';

  return new ProviderError({
    kind,
    message,
    retryable: kind === 'rate_limit' || kind === 'overloaded' || kind === 'network',
    retryAfterMs,
    providerCode: status || String(code || 'unknown')
  });
}