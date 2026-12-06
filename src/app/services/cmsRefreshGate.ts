// Publication-only CMS refresh policy. A document-scoped snapshot never
// expires into an automatic read; explicit refresh and verification stay fresh.
const QUOTA_COOLDOWN = 15 * 60_000;

function quotaError(error: unknown) {
  const detail = error as { status?: number; code?: string; message?: string } | null;
  return detail?.status === 402 || /\b402\b|exceed_cached_egress_quota/i.test(`${detail?.code || ''} ${detail?.message || ''}`);
}

export function createCmsRefreshGate<T>(now = Date.now) {
  let pending: Promise<T> | undefined;
  let quotaUntil = -Infinity;
  let lastError: unknown;
  let cached: { value: T } | undefined;
  let generation = 0;
  return {
    async read(load: () => Promise<T>, mode: 'initial' | 'manual' | 'verify' = 'manual'): Promise<T> {
      if (mode === 'verify' && pending) await pending.catch(() => {});
      if (pending) return pending;
      if (mode === 'initial' && cached) return cached.value;
      if (now() < quotaUntil) throw lastError;
      if (mode === 'initial' && lastError) throw lastError;
      const startedGeneration = generation;
      const task = Promise.resolve().then(load).then(value => { lastError = undefined; if (generation === startedGeneration) cached = { value }; return value; }).catch(error => {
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
