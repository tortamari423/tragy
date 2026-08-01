import { useCallback, useSyncExternalStore } from 'react';
import { quota } from '../engine/quota';
import { catalogMeta, subscribeCatalog } from '../engine/modelCatalog';
import type { QuotaSnapshot } from '../engine/quota';

/**
 * Live quota snapshot.
 *
 * `getSnapshot` MUST be referentially stable between real changes — React
 * compares the result by identity, so returning a fresh object each call sends
 * it into an infinite render loop. The ledger memoises the snapshot and
 * invalidates it on mutation; the interval only nudges it so the per-minute
 * buckets visibly refill.
 */
const getQuotaSnapshot = (): QuotaSnapshot => quota.getSnapshot();

export function useQuota(): QuotaSnapshot {
  const subscribe = useCallback((listener: () => void) => {
    const unsubscribe = quota.subscribe(listener);
    const timer = window.setInterval(() => quota.tick(), 5000);
    return () => {
      unsubscribe();
      window.clearInterval(timer);
    };
  }, []);

  return useSyncExternalStore(subscribe, getQuotaSnapshot, getQuotaSnapshot);
}

const getCatalogMeta = () => catalogMeta;

export function useCatalogMeta() {
  const subscribe = useCallback((listener: () => void) => subscribeCatalog(listener), []);
  return useSyncExternalStore(subscribe, getCatalogMeta, getCatalogMeta);
}