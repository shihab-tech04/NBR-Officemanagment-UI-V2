import { afterEach, describe, expect, it, vi } from 'vitest';
import { CMS_REFRESH_INTERVAL, createCmsRefreshGate, observeCmsForeground } from './cmsRefreshGate';

describe('bounded Office CMS reads', () => {
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('coalesces 100 concurrent triggers and throttles another 100 in the same minute', async () => {
    let now = 0;
    const gate = createCmsRefreshGate<number>(() => now);
    const load = vi.fn(async () => 42);
    await Promise.all(Array.from({ length: 100 }, () => gate.read(load, 'auto')));
    expect(load).toHaveBeenCalledTimes(1);
    await Promise.all(Array.from({ length: 100 }, () => gate.read(load, 'auto')));
    expect(load).toHaveBeenCalledTimes(1);
    now = 60_000;
    await gate.read(load, 'auto');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('deduplicates initial logo reads across remounts and refreshes explicitly after invalidation', async () => {
    const gate = createCmsRefreshGate<number>(() => 0);
    const load = vi.fn(async () => 7);
    expect(await Promise.all(Array.from({ length: 100 }, () => gate.read(load, 'initial')))).toEqual(Array(100).fill(7));
    expect(await gate.read(load, 'initial')).toBe(7);
    expect(load).toHaveBeenCalledTimes(1);
    gate.invalidate();
    await gate.read(load, 'verify');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('suppresses quota retries for fifteen minutes, including manual refresh and remount', async () => {
    let now = 0;
    const gate = createCmsRefreshGate<number>(() => now);
    const load = vi.fn<() => Promise<number>>().mockRejectedValueOnce(Object.assign(new Error('quota exhausted'), { status: 402 })).mockResolvedValue(9);
    await expect(gate.read(load, 'initial')).rejects.toThrow('quota exhausted');
    for (let i = 0; i < 100; i++) await gate.read(load, 'auto');
    await expect(gate.read(load, 'manual')).rejects.toThrow('quota exhausted');
    await expect(gate.read(load, 'initial')).rejects.toThrow('quota exhausted');
    expect(load).toHaveBeenCalledTimes(1);
    now = 15 * 60_000;
    expect(await gate.read(load, 'auto')).toBe(9);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('holds background reads after ordinary failure but preserves explicit retry', async () => {
    const gate = createCmsRefreshGate<number>(() => 0);
    const load = vi.fn<() => Promise<number>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(1);
    await expect(gate.read(load, 'initial')).rejects.toThrow('offline');
    for (let i = 0; i < 100; i++) await gate.read(load, 'auto');
    await expect(gate.read(load, 'initial')).rejects.toThrow('offline');
    expect(load).toHaveBeenCalledTimes(1);
    expect(await gate.read(load, 'manual')).toBe(1);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('waits for an earlier read then obtains fresh mandatory publication read-back', async () => {
    const gate = createCmsRefreshGate<number>();
    let resolve!: (value: number) => void;
    const before = gate.read(() => new Promise<number>(r => { resolve = r; }), 'auto');
    await Promise.resolve();
    const afterLoad = vi.fn(async () => 2);
    const after = gate.read(afterLoad, 'verify');
    expect(afterLoad).not.toHaveBeenCalled();
    resolve(1);
    expect(await before).toBe(1);
    expect(await after).toBe(2);
    expect(afterLoad).toHaveBeenCalledTimes(1);
  });

  it('uses one five-minute timer, ignores hidden tabs, and stops every listener on cleanup', () => {
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const refresh = vi.fn();
    const cleanup = observeCmsForeground(refresh);
    vi.advanceTimersByTime(CMS_REFRESH_INTERVAL * 3);
    expect(refresh).toHaveBeenCalledTimes(3);
    visibility.mockReturnValue('hidden');
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('online'));
    vi.advanceTimersByTime(CMS_REFRESH_INTERVAL * 10);
    expect(refresh).toHaveBeenCalledTimes(3);
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(refresh).toHaveBeenCalledTimes(4);
    cleanup();
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('online'));
    vi.advanceTimersByTime(CMS_REFRESH_INTERVAL);
    expect(refresh).toHaveBeenCalledTimes(4);
  });
});
