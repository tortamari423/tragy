/**
 * MockAdapter — the extension-path proof required by the V1 acceptance
 * criteria.
 *
 * It exists to demonstrate that adding a second provider is a FOLDER plus a
 * CATALOG ROW: this file imports nothing from the Gemini folder, and no agent,
 * router, cache or UI file needed a single change to accommodate it. It passes
 * the same ProviderAdapter contract suite GeminiAdapter passes.
 *
 * It is never routed to in V1 — it is not in the model catalog and is only
 * reachable from Settings → Providers → "Run contract suite".
 */

import { estimateTokens, hash } from '../../../../engine/format';
import { ProviderError } from '../types';
import type {
  DiscoveredModel,
  GenerateRequest,
  GenerateResult,
  KeyValidation,
  ProviderAdapter,
  StreamChunk,
  ToolCall } from
'../types';

const FAULT_MAP: Record<string, {kind: ProviderError['kind'];message: string;retryable: boolean;}> = {
  auth: { kind: 'auth', message: 'Mock key rejected.', retryable: false },
  rate_limit: { kind: 'rate_limit', message: 'Mock per-minute limit hit.', retryable: true },
  quota_exhausted: { kind: 'quota_exhausted', message: 'Mock daily quota exhausted.', retryable: false },
  safety_blocked: { kind: 'safety_blocked', message: 'Mock safety filter triggered.', retryable: true },
  overloaded: { kind: 'overloaded', message: 'Mock provider busy.', retryable: true }
};

export class MockAdapter implements ProviderAdapter {
  readonly id = 'mock';
  readonly label = 'Mock provider';
  readonly note = 'Contract-test double. Proves the adapter seam; never routed to.';

  async validateKey(key: string): Promise<KeyValidation> {
    return {
      valid: key.trim().length > 0,
      label: this.label,
      detail: 'Mock keys are accepted whenever they are non-empty.',
      last4: key.trim().slice(-4),
      trainsOnData: false
    };
  }

  async listModels(): Promise<DiscoveredModel[]> {
    return [
    {
      key: 'mock-small',
      displayName: 'Mock Small',
      contextWindow: 128_000,
      maxOutputTokens: 8_192,
      capabilities: ['structuredOutput', 'toolUse', 'code'],
      tier: 'free',
      suggestedClass: 'fast',
      limits: { rpm: 60, rpd: 10_000, tpm: 1_000_000 },
      costPerMTokIn: 0,
      costPerMTokOut: 0,
      quality: { base: 2 },
      avgLatencyMs: 40,
      supportsContextCaching: false,
      trainsOnData: false
    }];

  }

  async generate(request: GenerateRequest): Promise<GenerateResult> {
    const startedAt = Date.now();
    if (request.signal?.aborted) throw this.mapError(new DOMException('Aborted', 'AbortError'));

    const fault = request.faultInjection ?? 'none';
    if (fault !== 'none' && fault !== 'malformed_json') throw this.mapError(fault);

    const prompt = request.messages.map((m) => m.content).join('\n');
    const text = request.jsonSchema ?
    (() => {
      const payload = JSON.stringify({ ok: true, echo: prompt.slice(0, 80), fingerprint: hash(prompt) });
      return fault === 'malformed_json' ? payload.slice(0, payload.length - 5) : payload;
    })() :
    `Mock response for: ${prompt.slice(0, 160)}\nfingerprint ${hash(prompt)}`;

    let json: unknown;
    if (request.jsonSchema) {
      try {
        json = JSON.parse(text);
      } catch {
        throw new ProviderError({
          kind: 'parse_failure',
          message: 'Mock returned unparseable JSON.',
          retryable: true
        });
      }
    }

    const toolCalls: ToolCall[] = (request.tools ?? []).slice(0, 1).map((t) => ({
      name: t.name,
      args: { query: prompt.slice(0, 32) }
    }));

    const latencyMs = Math.max(1, Date.now() - startedAt);
    return {
      text,
      json,
      toolCalls,
      usage: {
        tokensIn: estimateTokens(prompt),
        tokensOut: estimateTokens(text),
        cachedTokens: request.cacheablePrefixTokens ?? 0
      },
      finishReason: toolCalls.length ? 'tool_calls' : 'stop',
      servedByModelKey: request.modelKey,
      latencyMs,
      ttftMs: 1
    };
  }

  async *stream(request: GenerateRequest): AsyncIterable<StreamChunk> {
    const result = await this.generate(request);
    const size = Math.ceil(result.text.length / 8) || 1;
    for (let i = 0; i < result.text.length; i += size) {
      if (request.signal?.aborted) {
        throw new ProviderError({ kind: 'cancelled', message: 'Mock stream cancelled.', retryable: false });
      }
      yield { type: 'text', delta: result.text.slice(i, i + size) };
      await new Promise((r) => setTimeout(r, 2));
    }
    for (const call of result.toolCalls) yield { type: 'tool_call', call };
    yield { type: 'usage', usage: result.usage };
    yield { type: 'done', result };
  }

  mapError(raw: unknown): ProviderError {
    if (raw instanceof ProviderError) return raw;
    if (raw instanceof DOMException && raw.name === 'AbortError') {
      return new ProviderError({ kind: 'cancelled', message: 'Mock request cancelled.', retryable: false });
    }
    const mapped = typeof raw === 'string' ? FAULT_MAP[raw] : undefined;
    if (mapped) {
      return new ProviderError({
        ...mapped,
        blockReason: mapped.kind === 'safety_blocked' ? 'Mock filter' : undefined,
        retryAfterMs: mapped.kind === 'rate_limit' ? 15_000 : undefined
      });
    }
    return new ProviderError({ kind: 'unknown', message: 'Unexpected mock error.', retryable: false });
  }
}

export const mockAdapter = new MockAdapter();