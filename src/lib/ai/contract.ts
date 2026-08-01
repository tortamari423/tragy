/**
 * The ProviderAdapter contract suite.
 *
 * Every adapter must pass all of these before it may appear in the catalog.
 * The suite is written against the neutral interface only — it imports no
 * provider folder — which is what makes "add a provider = add a folder"
 * verifiable rather than aspirational.
 */

import { ProviderError } from './providers/types';
import type { GenerateRequest, ProviderAdapter, StreamChunk } from './providers/types';

export type ContractCaseId =
'discovery' |
'streaming' |
'structured-output' |
'tool-calls' |
'usage-reporting' |
'error-mapping' |
'cancellation';

export interface ContractCaseResult {
  id: ContractCaseId;
  name: string;
  requirement: string;
  passed: boolean;
  detail: string;
  durationMs: number;
}

export interface ContractSuiteResult {
  adapterId: string;
  adapterLabel: string;
  cases: ContractCaseResult[];
  passed: boolean;
  ranAt: number;
  durationMs: number;
}

const BASE: Omit<GenerateRequest, 'modelKey'> = {
  messages: [
  { role: 'system', content: 'You are a contract test harness.' },
  { role: 'user', content: 'Return a short deterministic acknowledgement.' }],

  maxOutputTokens: 256,
  temperature: 0
};

interface Case {
  id: ContractCaseId;
  name: string;
  requirement: string;
  run: (adapter: ProviderAdapter, modelKey: string) => Promise<string>;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const CASES: Case[] = [
{
  id: 'discovery',
  name: 'Model discovery',
  requirement: 'listModels() returns at least one model with limits and capabilities.',
  run: async (adapter) => {
    const models = await adapter.listModels('AIza-contract-suite-key');
    assert(models.length > 0, 'listModels returned no models');
    const first = models[0];
    assert(first.key && first.displayName, 'model missing key/displayName');
    assert(first.limits.rpm > 0 && first.limits.rpd > 0, 'model missing rate limits');
    assert(first.capabilities.length > 0, 'model reported no capabilities');
    return `${models.length} models, first "${first.key}" (${first.limits.rpm} RPM / ${first.limits.rpd} RPD)`;
  }
},
{
  id: 'streaming',
  name: 'Streaming',
  requirement: 'stream() yields text deltas then a terminal done chunk carrying the full result.',
  run: async (adapter, modelKey) => {
    const chunks: StreamChunk[] = [];
    for await (const chunk of adapter.stream({ ...BASE, modelKey })) chunks.push(chunk);
    const deltas = chunks.filter((c) => c.type === 'text');
    const done = chunks[chunks.length - 1];
    assert(deltas.length >= 2, 'expected multiple text deltas');
    assert(done.type === 'done', 'stream did not terminate with a done chunk');
    const joined = deltas.map((c) => c.type === 'text' ? c.delta : '').join('');
    assert(done.type === 'done' && done.result.text === joined, 'done.result.text ≠ concatenated deltas');
    return `${deltas.length} deltas, ${joined.length} chars, terminal done chunk present`;
  }
},
{
  id: 'structured-output',
  name: 'Structured output',
  requirement: 'jsonSchema requests use native JSON mode and return parsed json.',
  run: async (adapter, modelKey) => {
    const result = await adapter.generate({
      ...BASE,
      modelKey,
      jsonSchema: {
        type: 'object',
        properties: { ok: { type: 'boolean' }, echo: { type: 'string' } },
        required: ['ok']
      }
    });
    assert(result.json !== undefined, 'json field was not populated');
    assert(typeof (result.json as {ok?: unknown;}).ok === 'boolean', 'schema field missing from json');
    return 'native JSON mode honoured, payload parsed';
  }
},
{
  id: 'tool-calls',
  name: 'Tool calls',
  requirement: 'Declared tools surface as neutral ToolCall objects with parsed args.',
  run: async (adapter, modelKey) => {
    const result = await adapter.generate({
      ...BASE,
      modelKey,
      tools: [
      {
        name: 'lookup_component',
        description: 'Find a component in the registry',
        parameters: { type: 'object', properties: { query: { type: 'string' } } }
      }]

    });
    assert(result.toolCalls.length > 0, 'no tool calls returned');
    assert(result.toolCalls[0].name === 'lookup_component', 'tool name not preserved');
    assert(typeof result.toolCalls[0].args === 'object', 'tool args not parsed to an object');
    return `${result.toolCalls.length} tool call, args parsed`;
  }
},
{
  id: 'usage-reporting',
  name: 'Usage reporting',
  requirement: 'Every result reports tokensIn/tokensOut/cachedTokens and the serving model.',
  run: async (adapter, modelKey) => {
    const result = await adapter.generate({ ...BASE, modelKey });
    assert(result.usage.tokensIn > 0, 'tokensIn not reported');
    assert(result.usage.tokensOut > 0, 'tokensOut not reported');
    assert(typeof result.usage.cachedTokens === 'number', 'cachedTokens not reported');
    assert(result.servedByModelKey === modelKey, 'servedByModelKey not attributable');
    return `${result.usage.tokensIn} in / ${result.usage.tokensOut} out, served by ${result.servedByModelKey}`;
  }
},
{
  id: 'error-mapping',
  name: 'Error mapping',
  requirement: 'Provider faults map to neutral kinds; safety blocks are distinct from failures.',
  run: async (adapter, modelKey) => {
    const expected: [GenerateRequest['faultInjection'], string][] = [
    ['auth', 'auth'],
    ['rate_limit', 'rate_limit'],
    ['quota_exhausted', 'quota_exhausted'],
    ['safety_blocked', 'safety_blocked'],
    ['overloaded', 'overloaded'],
    ['malformed_json', 'parse_failure']];

    const seen: string[] = [];
    for (const [fault, kind] of expected) {
      try {
        await adapter.generate({
          ...BASE,
          modelKey,
          faultInjection: fault,
          jsonSchema: fault === 'malformed_json' ? { type: 'object' } : undefined
        });
        throw new Error(`fault "${fault}" did not throw`);
      } catch (raw) {
        const err = raw instanceof ProviderError ? raw : adapter.mapError(raw);
        assert(err instanceof ProviderError, `fault "${fault}" produced a non-neutral error`);
        assert(err.kind === kind, `fault "${fault}" mapped to "${err.kind}", expected "${kind}"`);
        if (kind === 'safety_blocked') assert(err.blockReason, 'safety block did not name a reason');
        if (kind === 'rate_limit') assert(err.retryable, 'rate limit must be retryable');
        seen.push(err.kind);
      }
    }
    return `${seen.length} fault kinds mapped: ${seen.join(', ')}`;
  }
},
{
  id: 'cancellation',
  name: 'Cancellation',
  requirement: 'An aborted signal terminates the stream with kind "cancelled".',
  run: async (adapter, modelKey) => {
    const controller = new AbortController();
    let received = 0;
    try {
      for await (const chunk of adapter.stream({ ...BASE, modelKey, signal: controller.signal })) {
        if (chunk.type === 'text') {
          received += 1;
          if (received === 1) controller.abort();
        }
      }
      throw new Error('stream completed despite abort');
    } catch (raw) {
      const err = raw instanceof ProviderError ? raw : adapter.mapError(raw);
      assert(err.kind === 'cancelled', `abort mapped to "${err.kind}"`);
    }
    return 'abort honoured mid-stream and mapped to "cancelled"';
  }
}];


export const CONTRACT_CASE_COUNT = CASES.length;

export async function runContractSuite(adapter: ProviderAdapter): Promise<ContractSuiteResult> {
  const startedAt = Date.now();
  const models = await adapter.listModels('AIza-contract-suite-key').catch(() => []);
  const modelKey = models[0]?.key ?? 'unknown';

  const results: ContractCaseResult[] = [];
  for (const testCase of CASES) {
    const caseStart = Date.now();
    try {
      const detail = await testCase.run(adapter, modelKey);
      results.push({
        id: testCase.id,
        name: testCase.name,
        requirement: testCase.requirement,
        passed: true,
        detail,
        durationMs: Date.now() - caseStart
      });
    } catch (error) {
      results.push({
        id: testCase.id,
        name: testCase.name,
        requirement: testCase.requirement,
        passed: false,
        detail: error instanceof Error ? error.message : String(error),
        durationMs: Date.now() - caseStart
      });
    }
  }

  return {
    adapterId: adapter.id,
    adapterLabel: adapter.label,
    cases: results,
    passed: results.every((r) => r.passed),
    ranAt: Date.now(),
    durationMs: Date.now() - startedAt
  };
}