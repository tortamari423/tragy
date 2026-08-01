/**
 * Quota optimisation — the V1 replacement for cost optimisation.
 *
 * With one free provider, dollars are not the scarce resource: requests per
 * minute and per day are. This module is the enforcement point.
 *
 *  · Strict token bucket per (model, key) honouring RPM, RPD and TPM.
 *  · Multi-key pool with round-robin and automatic cool-down of exhausted keys.
 *  · Rate-limit / retry-after signals read from responses adapt the limits at
 *    runtime rather than trusting the static numbers.
 *  · A four-step degradation policy on exhaustion: cache → downgrade → queue →
 *    explicit failure with a reset timestamp. Never a generic error.
 */

import { getModel, listModels } from './modelCatalog';
import { downgradeClass } from './modelClasses';
import type { ModelClass } from './types';

const MINUTE = 60_000;
const DAY = 86_400_000;

export interface ApiKeyEntry {
  id: string;
  label: string;
  last4: string;
  addedAt: number;
  enabled: boolean;
}

interface Bucket {
  minuteStart: number;
  minuteRequests: number;
  minuteTokens: number;
  dayStart: number;
  dayRequests: number;
  /** Provider-reported override of the static RPM, when one arrives. */
  observedRpm: number | null;
  observedRpd: number | null;
  cooldownUntil: number;
}

export type ReserveOutcome =
{kind: 'ok';keyId: string;modelId: string;} |
{kind: 'queued';keyId: string;modelId: string;waitMs: number;reason: string;} |
{kind: 'exhausted';modelId: string;resetAt: number;reason: string;};

export type DegradationStep = 'cache' | 'downgrade' | 'queue' | 'fail';

export interface DegradationPlan {
  step: DegradationStep;
  modelId: string | null;
  modelClass: ModelClass;
  waitMs: number;
  resetAt: number | null;
  message: string;
}

export interface ModelQuota {
  modelId: string;
  displayName: string;
  modelClass: ModelClass;
  rpmLimit: number;
  rpmUsed: number;
  rpdLimit: number;
  rpdUsed: number;
  tpmLimit: number;
  tpmUsed: number;
  /** 0–1, share of the day's requests still available */
  headroom: number;
  resetAt: number;
  cooldownUntil: number;
}

export interface QuotaSnapshot {
  keys: (ApiKeyEntry & {rpdUsed: number;rpdLimit: number;cooldownUntil: number;})[];
  models: ModelQuota[];
  requestsUsedToday: number;
  requestsRemainingToday: number;
  requestsSavedByCache: number;
  /** Requests per hour over the current session. */
  currentRate: number;
  resetAt: number;
  /** null when the current rate will not exhaust the budget today. */
  projectedExhaustionAt: number | null;
  queuedRequests: number;
  degradedJudge: boolean;
}

type Listener = () => void;

function keyOf(modelId: string, keyId: string): string {
  return `${modelId}::${keyId}`;
}

function nextMidnightUtc(now: number): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0);
}

class QuotaLedger {
  private keys: ApiKeyEntry[] = [];
  private buckets = new Map<string, Bucket>();
  private listeners = new Set<Listener>();
  private cursor = 0;
  private sessionStart = Date.now();
  private cacheSaves = 0;
  private queued = 0;
  private snapshotCache: QuotaSnapshot | null = null;

  /* ------------------------------------------------------------ key pool */

  addKey(entry: Omit<ApiKeyEntry, 'id' | 'addedAt' | 'enabled'> & Partial<ApiKeyEntry>): ApiKeyEntry {
    const key: ApiKeyEntry = {
      id: entry.id ?? `key_${this.keys.length + 1}`,
      label: entry.label,
      last4: entry.last4,
      addedAt: entry.addedAt ?? Date.now(),
      enabled: entry.enabled ?? true
    };
    this.keys = [...this.keys.filter((k) => k.id !== key.id), key];
    this.emit();
    return key;
  }

  removeKey(id: string): void {
    this.keys = this.keys.filter((k) => k.id !== id);
    this.emit();
  }

  setKeyEnabled(id: string, enabled: boolean): void {
    this.keys = this.keys.map((k) => k.id === id ? { ...k, enabled } : k);
    this.emit();
  }

  listKeys(): ApiKeyEntry[] {
    return this.keys;
  }

  /* -------------------------------------------------------------- buckets */

  private bucket(modelId: string, keyId: string, now: number): Bucket {
    const id = keyOf(modelId, keyId);
    let b = this.buckets.get(id);
    if (!b) {
      b = {
        minuteStart: now,
        minuteRequests: 0,
        minuteTokens: 0,
        dayStart: now,
        dayRequests: 0,
        observedRpm: null,
        observedRpd: null,
        cooldownUntil: 0
      };
      this.buckets.set(id, b);
    }
    if (now - b.minuteStart >= MINUTE) {
      b.minuteStart = now;
      b.minuteRequests = 0;
      b.minuteTokens = 0;
    }
    if (now - b.dayStart >= DAY) {
      b.dayStart = now;
      b.dayRequests = 0;
    }
    return b;
  }

  private limitsFor(modelId: string, keyId: string, now: number) {
    const model = getModel(modelId);
    const b = this.bucket(modelId, keyId, now);
    return {
      rpm: b.observedRpm ?? model.limits.rpm,
      rpd: b.observedRpd ?? model.limits.rpd,
      tpm: model.limits.tpm,
      bucket: b
    };
  }

  /* ------------------------------------------------------------- reserve */

  /**
   * Try to take one request slot for `modelId`. Round-robins across enabled
   * keys, skipping any in cool-down.
   */
  reserve(modelId: string, estimatedTokens: number, now = Date.now()): ReserveOutcome {
    const usable = this.keys.filter((k) => k.enabled);
    if (!usable.length) {
      return {
        kind: 'exhausted',
        modelId,
        resetAt: now,
        reason: 'No Gemini API key configured. Add one in Settings → Providers.'
      };
    }

    let softestWait = Number.POSITIVE_INFINITY;
    let softestKey = usable[0].id;
    let softestReason = '';
    let allDayExhausted = true;
    let dayResetAt = now;

    for (let i = 0; i < usable.length; i += 1) {
      const key = usable[(this.cursor + i) % usable.length];
      const { rpm, rpd, tpm, bucket } = this.limitsFor(modelId, key.id, now);

      if (bucket.cooldownUntil > now) {
        const wait = bucket.cooldownUntil - now;
        if (wait < softestWait) {
          softestWait = wait;
          softestKey = key.id;
          softestReason = 'key cooling down after a provider rate-limit signal';
        }
        continue;
      }

      if (bucket.dayRequests >= rpd) {
        dayResetAt = Math.max(dayResetAt, bucket.dayStart + DAY);
        continue;
      }
      allDayExhausted = false;

      const minuteFull = bucket.minuteRequests >= rpm;
      const tokensFull = bucket.minuteTokens + estimatedTokens > tpm;
      if (minuteFull || tokensFull) {
        const wait = Math.max(0, bucket.minuteStart + MINUTE - now);
        if (wait < softestWait) {
          softestWait = wait;
          softestKey = key.id;
          softestReason = minuteFull ?
          `${rpm} requests/min reached on this key` :
          `${Math.round(tpm / 1000)}k tokens/min reached on this key`;
        }
        continue;
      }

      this.cursor = (this.cursor + i + 1) % usable.length;
      bucket.minuteRequests += 1;
      bucket.minuteTokens += estimatedTokens;
      bucket.dayRequests += 1;
      this.emit();
      return { kind: 'ok', keyId: key.id, modelId };
    }

    if (allDayExhausted) {
      return {
        kind: 'exhausted',
        modelId,
        resetAt: nextMidnightUtc(now),
        reason: `Daily free-tier request budget for ${getModel(modelId).displayName} is spent on every key.`
      };
    }

    this.queued += 1;
    this.emit();
    return {
      kind: 'queued',
      keyId: softestKey,
      modelId,
      waitMs: Number.isFinite(softestWait) ? softestWait : MINUTE,
      reason: softestReason || 'free quota pacing'
    };
  }

  releaseQueued(): void {
    this.queued = Math.max(0, this.queued - 1);
    this.emit();
  }

  /** Record real usage after a call completes. */
  commit(modelId: string, keyId: string, tokensIn: number, tokensOut: number, now = Date.now()): void {
    const b = this.bucket(modelId, keyId, now);
    b.minuteTokens += tokensIn + tokensOut;
    this.emit();
  }

  /**
   * Adapt to what the provider actually says instead of trusting the docs.
   * Called with the rate-limit headers / RetryInfo of every response.
   */
  observeProviderSignal(
  modelId: string,
  keyId: string,
  signal: {remainingRequestsToday?: number;limitRpm?: number;retryAfterMs?: number;},
  now = Date.now())
  : void {
    const b = this.bucket(modelId, keyId, now);
    if (typeof signal.limitRpm === 'number' && signal.limitRpm > 0) b.observedRpm = signal.limitRpm;
    if (typeof signal.remainingRequestsToday === 'number') {
      b.observedRpd = b.dayRequests + Math.max(0, signal.remainingRequestsToday);
    }
    if (typeof signal.retryAfterMs === 'number' && signal.retryAfterMs > 0) {
      b.cooldownUntil = now + signal.retryAfterMs;
    }
    this.emit();
  }

  /** A provider 429 puts the key into cool-down rather than hammering it. */
  coolDown(modelId: string, keyId: string, ms: number, now = Date.now()): void {
    this.bucket(modelId, keyId, now).cooldownUntil = now + ms;
    this.emit();
  }

  noteCacheSave(count = 1): void {
    this.cacheSaves += count;
    this.emit();
  }

  /* --------------------------------------------------- degradation policy */

  /**
   * The four-step policy, in order. `cacheAvailable` short-circuits at step 1.
   */
  planDegradation(
  requestedClass: ModelClass,
  modelId: string,
  estimatedTokens: number,
  cacheAvailable: boolean,
  now = Date.now())
  : DegradationPlan {
    if (cacheAvailable) {
      return {
        step: 'cache',
        modelId,
        modelClass: requestedClass,
        waitMs: 0,
        resetAt: null,
        message: 'Served from cache — no request spent.'
      };
    }

    const primary = this.reserve(modelId, estimatedTokens, now);
    if (primary.kind === 'ok') {
      return {
        step: 'cache',
        modelId,
        modelClass: requestedClass,
        waitMs: 0,
        resetAt: null,
        message: 'Quota available.'
      };
    }

    // 2 — downgrade the class
    let cls = requestedClass;
    while (cls !== 'fast') {
      cls = downgradeClass(cls);
      const candidate = listModels().find((m) => m.modelClass === cls && m.enabled);
      if (!candidate) continue;
      const attempt = this.reserve(candidate.id, estimatedTokens, now);
      if (attempt.kind === 'ok') {
        return {
          step: 'downgrade',
          modelId: candidate.id,
          modelClass: cls,
          waitMs: 0,
          resetAt: null,
          message: `class:${requestedClass} is out of quota — downgraded to class:${cls} (${candidate.displayName}).`
        };
      }
    }

    // 3 — queue until the window reopens
    if (primary.kind === 'queued') {
      return {
        step: 'queue',
        modelId,
        modelClass: requestedClass,
        waitMs: primary.waitMs,
        resetAt: now + primary.waitMs,
        message: `Queued — free quota pacing (${primary.reason}).`
      };
    }

    // 4 — explicit, actionable failure with the reset timestamp
    return {
      step: 'fail',
      modelId: null,
      modelClass: requestedClass,
      waitMs: 0,
      resetAt: primary.resetAt,
      message: `${primary.reason} Quota resets ${new Date(primary.resetAt).toUTCString()}. Add another key in Settings → Providers, or resume after the reset.`
    };
  }

  /* -------------------------------------------------------------- reading */

  snapshot(now = Date.now()): QuotaSnapshot {
    const models = listModels().map<ModelQuota>((m) => {
      const totals = this.keys.
      filter((k) => k.enabled).
      map((k) => this.limitsFor(m.id, k.id, now));
      const rpdLimit = totals.reduce((s, t) => s + t.rpd, 0);
      const rpdUsed = totals.reduce((s, t) => s + t.bucket.dayRequests, 0);
      const rpmLimit = totals.reduce((s, t) => s + t.rpm, 0);
      const rpmUsed = totals.reduce((s, t) => s + t.bucket.minuteRequests, 0);
      const tpmLimit = totals.reduce((s, t) => s + t.tpm, 0);
      const tpmUsed = totals.reduce((s, t) => s + t.bucket.minuteTokens, 0);
      return {
        modelId: m.id,
        displayName: m.displayName,
        modelClass: m.modelClass,
        rpmLimit,
        rpmUsed,
        rpdLimit,
        rpdUsed,
        tpmLimit,
        tpmUsed,
        headroom: rpdLimit ? Math.max(0, 1 - rpdUsed / rpdLimit) : 0,
        resetAt: nextMidnightUtc(now),
        cooldownUntil: Math.max(0, ...totals.map((t) => t.bucket.cooldownUntil))
      };
    });

    const requestsUsedToday = models.reduce((s, m) => s + m.rpdUsed, 0);
    const requestsLimit = models.reduce((s, m) => s + m.rpdLimit, 0);
    const remaining = Math.max(0, requestsLimit - requestsUsedToday);
    const elapsedHours = Math.max(0.05, (now - this.sessionStart) / 3_600_000);
    const currentRate = requestsUsedToday / elapsedHours;
    const resetAt = nextMidnightUtc(now);
    const projected =
    currentRate > 0 && remaining / currentRate < (resetAt - now) / 3_600_000 ?
    now + remaining / currentRate * 3_600_000 :
    null;

    const reasoningModels = models.filter((m) => m.modelClass === 'reasoning');
    const snapshot: QuotaSnapshot = {
      keys: this.keys.map((k) => {
        const perModel = listModels().map((m) => this.limitsFor(m.id, k.id, now));
        return {
          ...k,
          rpdUsed: perModel.reduce((s, t) => s + t.bucket.dayRequests, 0),
          rpdLimit: perModel.reduce((s, t) => s + t.rpd, 0),
          cooldownUntil: Math.max(0, ...perModel.map((t) => t.bucket.cooldownUntil))
        };
      }),
      models,
      requestsUsedToday,
      requestsRemainingToday: remaining,
      requestsSavedByCache: this.cacheSaves,
      currentRate,
      resetAt,
      projectedExhaustionAt: projected,
      queuedRequests: this.queued,
      // The judge must not be the model under review. With one reasoning-class
      // model available, that guarantee cannot be met.
      degradedJudge: reasoningModels.length < 2
    };
    return snapshot;
  }

  /**
   * REFERENTIALLY STABLE snapshot. React's useSyncExternalStore compares the
   * result by identity, so this must return the exact same object until the
   * ledger actually changes — otherwise every render looks like a new store
   * and React loops until it bails out.
   */
  getSnapshot(): QuotaSnapshot {
    if (!this.snapshotCache) this.snapshotCache = this.snapshot();
    return this.snapshotCache;
  }

  getCachedSnapshot(): QuotaSnapshot {
    return this.getSnapshot();
  }

  /** Recompute the time-based buckets. Called on an interval by the UI. */
  tick(): void {
    this.emit();
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    this.snapshotCache = null;
    for (const l of this.listeners) l();
  }

  /** Test/demo helper — burn requests to reproduce the degradation path. */
  simulateSpend(modelId: string, requests: number, now = Date.now()): void {
    for (const key of this.keys.filter((k) => k.enabled)) {
      const b = this.bucket(modelId, key.id, now);
      b.dayRequests = Math.min(b.dayRequests + requests, this.limitsFor(modelId, key.id, now).rpd);
    }
    this.emit();
  }

  reset(): void {
    this.buckets.clear();
    this.cacheSaves = 0;
    this.queued = 0;
    this.sessionStart = Date.now();
    this.emit();
  }
}

export const quota = new QuotaLedger();

/** The demo workspace boots with one validated free-tier key. Settings →
 *  Providers adds, disables and removes keys in the pool. */
quota.addKey({ id: 'key_primary', label: 'AI Studio key', last4: 'f4c2' });

export function formatResetIn(resetAt: number, now = Date.now()): string {
  const ms = Math.max(0, resetAt - now);
  const hours = Math.floor(ms / 3_600_000);
  const mins = Math.floor(ms % 3_600_000 / 60_000);
  if (hours >= 1) return `${hours}h ${mins}m`;
  if (mins >= 1) return `${mins}m`;
  return `${Math.ceil(ms / 1000)}s`;
}