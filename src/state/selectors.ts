import { MODEL_CATALOG, getModel } from '../engine/modelCatalog';
import type { AgentId, Mode, Task, UsageEvent } from '../engine/types';

/** V1 is free-tier only, so requests — not dollars — are the scarce unit.
 *  The "cheap" split becomes a class:fast split. */
function isFastClass(modelId: string): boolean {
  return getModel(modelId).modelClass === 'fast';
}

const DAY = 86_400_000;

export function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function spendToday(usage: UsageEvent[]): number {
  const start = startOfDay(Date.now());
  return usage.filter((u) => u.createdAt >= start).reduce((s, u) => s + u.costCents, 0);
}

export function spendThisMonth(usage: UsageEvent[]): number {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return usage.filter((u) => u.createdAt >= d.getTime()).reduce((s, u) => s + u.costCents, 0);
}

export interface DailyPoint {
  day: string;
  ts: number;
  cents: number;
  cheapCents: number;
  frontierCents: number;
  tokens: number;
  cachedTokens: number;
  /** requests spent that day — the meaningful axis on a free tier */
  requests: number;
  fastRequests: number;
}

export function dailySeries(usage: UsageEvent[], days = 21): DailyPoint[] {
  const today = startOfDay(Date.now());
  const points: DailyPoint[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const ts = today - i * DAY;
    const bucket = usage.filter((u) => startOfDay(u.createdAt) === ts);
    const cheap = bucket.filter((u) => isFastClass(u.modelId)).reduce((s, u) => s + u.costCents, 0);
    const frontier = bucket.filter((u) => !isFastClass(u.modelId)).reduce((s, u) => s + u.costCents, 0);
    points.push({
      ts,
      day: new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' }),
      cents: cheap + frontier,
      cheapCents: cheap,
      frontierCents: frontier,
      tokens: bucket.reduce((s, u) => s + u.tokensIn + u.tokensOut, 0),
      cachedTokens: bucket.reduce((s, u) => s + u.cachedTokens, 0),
      requests: bucket.length,
      fastRequests: bucket.filter((u) => isFastClass(u.modelId)).length
    });
  }
  return points;
}

export function byAgent(usage: UsageEvent[]): {agent: AgentId;cents: number;tokens: number;}[] {
  const map = new Map<AgentId, {cents: number;tokens: number;}>();
  for (const u of usage) {
    const prev = map.get(u.agent) ?? { cents: 0, tokens: 0 };
    map.set(u.agent, {
      cents: prev.cents + u.costCents,
      tokens: prev.tokens + u.tokensIn + u.tokensOut
    });
  }
  return [...map.entries()].
  map(([agent, v]) => ({ agent, ...v })).
  sort((a, b) => b.cents - a.cents);
}

export function byModel(usage: UsageEvent[]): {modelId: string;label: string;cents: number;calls: number;}[] {
  const map = new Map<string, {cents: number;calls: number;}>();
  for (const u of usage) {
    const prev = map.get(u.modelId) ?? { cents: 0, calls: 0 };
    map.set(u.modelId, { cents: prev.cents + u.costCents, calls: prev.calls + 1 });
  }
  return [...map.entries()].
  map(([modelId, v]) => ({
    modelId,
    label: MODEL_CATALOG.find((m) => m.id === modelId)?.displayName ?? modelId,
    ...v
  })).
  sort((a, b) => b.cents - a.cents);
}

export function byMode(usage: UsageEvent[]): {mode: Mode;cents: number;}[] {
  const modes: Mode[] = ['text', 'component', 'web'];
  return modes.map((mode) => ({
    mode,
    cents: usage.filter((u) => u.mode === mode).reduce((s, u) => s + u.costCents, 0)
  }));
}

/** The headline KPI on a free tier: REQUESTS per completed task must trend
 *  down over a session. Cost stays in the payload but is $0.00 by definition. */
export function requestsPerTaskSeries(
tasks: Task[],
usage: UsageEvent[])
: {label: string;requests: number;cents: number;title: string;}[] {
  const byTask = new Map<string, number>();
  for (const u of usage) {
    if (!u.taskId) continue;
    byTask.set(u.taskId, (byTask.get(u.taskId) ?? 0) + 1);
  }
  return tasks.
  filter((t) => t.status === 'complete').
  sort((a, b) => a.createdAt - b.createdAt).
  map((t, i) => ({
    label: `#${i + 1}`,
    requests: byTask.get(t.id) ?? Math.max(1, Math.round(t.tokensIn / 4200)),
    cents: t.costCents,
    title: t.title
  }));
}

/** Share of requests served by class:fast — the free-tier equivalent of the
 *  old "cheap spend ratio". */
export function fastClassRatio(usage: UsageEvent[]): number {
  if (!usage.length) return 0;
  return usage.filter((u) => isFastClass(u.modelId)).length / usage.length;
}

export function projectedMonth(usage: UsageEvent[]): number {
  const now = new Date();
  const dayOfMonth = now.getDate();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const spent = spendThisMonth(usage);
  return spent / Math.max(1, dayOfMonth) * daysInMonth;
}