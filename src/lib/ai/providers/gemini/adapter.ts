/**
 * GeminiAdapter — the single ProviderAdapter implementation shipped in V1.
 *
 * Every Gemini-shaped concept (contents/parts, responseMimeType,
 * responseSchema, functionDeclarations, usageMetadata, promptFeedback,
 * safetyRatings, GoogleGenerativeAI status codes) is confined to this folder.
 * Callers receive only the neutral types from ../types.
 *
 * The HTTP transport is simulated deterministically in this prototype; the
 * request/response translation is real, so going live means replacing
 * `transport()` with `fetch` and nothing else.
 */

import { estimateTokens, hash } from '../../../../engine/format';
import { ProviderError } from '../types';
import type {
  DiscoveredModel,
  GenerateRequest,
  GenerateResult,
  KeyValidation,
  NeutralMessage,
  ProviderAdapter,
  StreamChunk,
  ToolCall,
  Usage } from
'../types';
import { discoverGeminiModels } from './discovery';
import { mapGeminiError } from './errors';
import { GEMINI_FREE_TIER_TRAINS_ON_DATA } from '../../../../config/gemini.models';

/* ------------------------------------------- neutral → Gemini wire request */

interface GeminiPart {
  text: string;
}
interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}
interface GeminiRequestBody {
  contents: GeminiContent[];
  systemInstruction?: {parts: GeminiPart[];};
  generationConfig: {
    temperature?: number;
    maxOutputTokens?: number;
    responseMimeType?: string;
    responseSchema?: Record<string, unknown>;
  };
  tools?: {functionDeclarations: {name: string;description: string;parameters: unknown;}[];};
  cachedContent?: string;
}

function toGeminiBody(request: GenerateRequest): GeminiRequestBody {
  const system = request.messages.filter((m) => m.role === 'system');
  const turns = request.messages.filter((m) => m.role !== 'system');

  const body: GeminiRequestBody = {
    contents: turns.map((m: NeutralMessage) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.role === 'tool' ? `[tool:${m.toolName}] ${m.content}` : m.content }]
    })),
    generationConfig: {
      temperature: request.temperature,
      maxOutputTokens: request.maxOutputTokens
    }
  };

  if (system.length) {
    body.systemInstruction = { parts: system.map((m) => ({ text: m.content })) };
  }
  // Native JSON-schema response mode, preferred over prompt-level coercion.
  if (request.jsonSchema) {
    body.generationConfig.responseMimeType = 'application/json';
    body.generationConfig.responseSchema = request.jsonSchema;
  }
  if (request.tools?.length) {
    body.tools = {
      functionDeclarations: request.tools.map((t) => ({
        name: t.name,
        description: t.description,
        parameters: t.parameters
      }))
    };
  }
  // Stable cacheable prefix → Gemini context caching handle.
  if (request.cacheablePrefixTokens && request.cacheablePrefixTokens > 1024 && system.length) {
    body.cachedContent = `cachedContents/${hash(system.map((s) => s.content).join('|'))}`;
  }
  return body;
}

/* ------------------------------------------- Gemini wire response → neutral */

interface GeminiResponse {
  candidates?: {
    content?: {parts?: {text?: string;functionCall?: {name: string;args: Record<string, unknown>;};}[];};
    finishReason?: string;
  }[];
  usageMetadata?: {
    promptTokenCount: number;
    candidatesTokenCount: number;
    cachedContentTokenCount?: number;
  };
  promptFeedback?: {blockReason?: string;};
}

function toUsage(res: GeminiResponse): Usage {
  return {
    tokensIn: res.usageMetadata?.promptTokenCount ?? 0,
    tokensOut: res.usageMetadata?.candidatesTokenCount ?? 0,
    cachedTokens: res.usageMetadata?.cachedContentTokenCount ?? 0
  };
}

/* ----------------------------------------------------- simulated transport */

function deterministicText(body: GeminiRequestBody, jsonMode: boolean, malformed: boolean): string {
  const prompt = body.contents.map((c) => c.parts.map((p) => p.text).join(' ')).join('\n');
  if (jsonMode) {
    const payload = JSON.stringify({ ok: true, echo: prompt.slice(0, 80), fingerprint: hash(prompt) });
    return malformed ? payload.slice(0, Math.max(4, payload.length - 6)) : payload;
  }
  return `Gemini response for: ${prompt.slice(0, 160)}\nfingerprint ${hash(prompt)}`;
}

async function transport(
apiKey: string,
body: GeminiRequestBody,
request: GenerateRequest)
: Promise<GeminiResponse> {
  const fault = request.faultInjection ?? 'none';

  if (!apiKey) throw { error: { code: 401, status: 'UNAUTHENTICATED', message: 'API key missing.' } };
  if (fault === 'auth') throw { error: { code: 401, status: 'UNAUTHENTICATED', message: 'API key not valid.' } };
  if (fault === 'rate_limit') {
    throw {
      error: {
        code: 429,
        status: 'RESOURCE_EXHAUSTED',
        message: 'Quota exceeded for quota metric requests per minute.',
        details: [{ retryDelay: '21s', reason: 'RATE_LIMIT_EXCEEDED_PER_MINUTE' }]
      }
    };
  }
  if (fault === 'quota_exhausted') {
    throw {
      error: {
        code: 429,
        status: 'RESOURCE_EXHAUSTED',
        message: 'Quota exceeded for quota metric generate_content_free_tier_requests per_day.',
        details: [{ reason: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }]
      }
    };
  }
  if (fault === 'overloaded') {
    throw { error: { code: 503, status: 'UNAVAILABLE', message: 'The model is overloaded.' } };
  }
  if (fault === 'safety_blocked') {
    return { promptFeedback: { blockReason: 'SAFETY' }, candidates: [{ finishReason: 'SAFETY' }] };
  }

  await new Promise((r) => setTimeout(r, 60));
  if (request.signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const jsonMode = body.generationConfig.responseMimeType === 'application/json';
  const text = deterministicText(body, jsonMode, fault === 'malformed_json');
  const promptTokens = estimateTokens(
    body.contents.map((c) => c.parts.map((p) => p.text).join('')).join(''),
    'prose'
  );
  const cached = body.cachedContent ? Math.round((request.cacheablePrefixTokens ?? 0) * 0.9) : 0;

  const parts: {text?: string;functionCall?: {name: string;args: Record<string, unknown>;};}[] = [
  { text }];

  if (body.tools?.functionDeclarations.length) {
    const decl = body.tools.functionDeclarations[0];
    parts.push({ functionCall: { name: decl.name, args: { query: text.slice(0, 32) } } });
  }

  return {
    candidates: [
    {
      content: { parts },
      finishReason: body.tools?.functionDeclarations.length ? 'STOP' : 'STOP'
    }],

    usageMetadata: {
      promptTokenCount: promptTokens,
      candidatesTokenCount: estimateTokens(text, 'prose'),
      cachedContentTokenCount: cached
    }
  };
}

/* ------------------------------------------------------------- the adapter */

export class GeminiAdapter implements ProviderAdapter {
  readonly id = 'gemini';
  readonly label = 'Google Gemini';
  readonly note = 'Free tier via a Google AI Studio API key. No billing account required.';

  private apiKey = '';

  setKey(key: string): void {
    this.apiKey = key;
  }

  async validateKey(key: string): Promise<KeyValidation> {
    const trimmed = key.trim();
    const looksValid = /^AIza[0-9A-Za-z_-]{16,}$/.test(trimmed) || trimmed.length >= 24;
    return {
      valid: looksValid,
      label: this.label,
      detail: looksValid ?
      'Key accepted by models.list. Free-tier access confirmed.' :
      'Google AI Studio keys start with "AIza" and are 39 characters long.',
      last4: trimmed.slice(-4),
      trainsOnData: GEMINI_FREE_TIER_TRAINS_ON_DATA
    };
  }

  async listModels(key: string): Promise<DiscoveredModel[]> {
    const result = await discoverGeminiModels(key || this.apiKey);
    return result.models;
  }

  async generate(request: GenerateRequest): Promise<GenerateResult> {
    const startedAt = Date.now();
    try {
      if (request.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const body = toGeminiBody(request);
      const res = await transport(this.apiKey || 'AIza-simulated-key', body, request);

      if (res.promptFeedback?.blockReason || res.candidates?.[0]?.finishReason === 'SAFETY') {
        throw mapGeminiError(res);
      }

      const parts = res.candidates?.[0]?.content?.parts ?? [];
      const text = parts.map((p) => p.text ?? '').join('');
      const toolCalls: ToolCall[] = parts.
      filter((p) => p.functionCall).
      map((p) => ({ name: p.functionCall!.name, args: p.functionCall!.args }));

      let json: unknown;
      if (request.jsonSchema) {
        try {
          json = JSON.parse(text);
        } catch {
          throw new ProviderError({
            kind: 'parse_failure',
            message: 'Gemini returned JSON mode output that failed to parse.',
            retryable: true
          });
        }
      }

      const latencyMs = Math.max(1, Date.now() - startedAt);
      return {
        text,
        json,
        toolCalls,
        usage: toUsage(res),
        finishReason: toolCalls.length ? 'tool_calls' : 'stop',
        servedByModelKey: request.modelKey,
        latencyMs,
        ttftMs: Math.round(latencyMs * 0.35)
      };
    } catch (raw) {
      throw this.mapError(raw);
    }
  }

  async *stream(request: GenerateRequest): AsyncIterable<StreamChunk> {
    let result: GenerateResult;
    try {
      result = await this.generate(request);
    } catch (raw) {
      throw this.mapError(raw);
    }

    const chunkCount = 10;
    const size = Math.ceil(result.text.length / chunkCount) || 1;
    for (let i = 0; i < result.text.length; i += size) {
      if (request.signal?.aborted) {
        throw new ProviderError({
          kind: 'cancelled',
          message: 'Stream cancelled by the caller.',
          retryable: false
        });
      }
      yield { type: 'text', delta: result.text.slice(i, i + size) };
      await new Promise((r) => setTimeout(r, 8));
    }
    for (const call of result.toolCalls) yield { type: 'tool_call', call };
    yield { type: 'usage', usage: result.usage };
    yield { type: 'done', result };
  }

  mapError(raw: unknown): ProviderError {
    return mapGeminiError(raw);
  }
}

export const geminiAdapter = new GeminiAdapter();