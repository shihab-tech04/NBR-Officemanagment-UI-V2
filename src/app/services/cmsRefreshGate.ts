// Read-only CMS refresh policy. Writes and mandatory publication read-back
// remain explicit, never scheduled by the foreground listener.
export const CMS_REFRESH_INTERVAL = 5 * 60_000;
const MIN_AUTO_INTERVAL = 60_000;
const QUOTA_COOLDOWN = 15 * 60_000;

function quotaError(error: unknown) {
  const detail = error as { status?: number; code?: string; message?: string } | null;
  return detail?.status === 402 || /\b402\b|exceed_cached_egress_quota/i.test(`${detail?.code || ''} ${detail?.message || ''}`);
}

export function createCmsRefreshGate<T>(now = Date.now) {
  let pending: Promise<T> | undefined;
  let lastStarted = -Infinity;
  let quotaUntil = -Infinity;
  let lastError: unknown;
  let cached: { value: T; at: number } | undefined;
  let generation = 0;
  return {
    async read(load: () => Promise<T>, mode: 'auto' | 'initial' | 'manual' | 'verify' = 'manual'): Promise<T | undefined> {
      if (mode === 'auto' && (pending || now() - lastStarted < MIN_AUTO_INTERVAL || now() < quotaUntil)) return;
      if (mode === 'verify' && pending) await pending.catch(() => {});
      if (pending) return pending;
      if (now() < quotaUntil) throw lastError;
      if (mode === 'initial' && cached && now() - cached.at < MIN_AUTO_INTERVAL) return cached.value;
      if (mode === 'initial' && lastError && now() - lastStarted < MIN_AUTO_INTERVAL) throw lastError;
      lastStarted = now();
      const startedGeneration = generation;
      const task = Promise.resolve().then(load).then(value => { lastError = undefined; if (generation === startedGeneration) cached = { value, at: now() }; return value; }).catch(error => {
        lastError = error;
        if (quotaError(error)) { quotaUntil = now() + QUOTA_COOLDOWN; lastError = error; }
        throw error;
      });
      pending = task;
      try { return await task; }
      finally { if (pending === task) pending = undefined; }
    },
    invalidate() { generation++; cached = undefined; },
  };
}

/** No Realtime connection; only bounded visible-tab fallback and foreground events. */
export function observeCmsForeground(refresh: () => void) {
  const sync = () => { if (document.visibilityState === 'visible') refresh(); };
  window.addEventListener('focus', sync);
  window.addEventListener('online', sync);
  document.addEventListener('visibilitychange', sync);
  const timer = window.setInterval(sync, CMS_REFRESH_INTERVAL);
  return () => {
    window.removeEventListener('focus', sync);
    window.removeEventListener('online', sync);
    document.removeEventListener('visibilitychange', sync);
    window.clearInterval(timer);
  };
}
