import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCmsRefreshGate } from './cmsRefreshGate';

describe('bounded Office CMS reads', () => {
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('coalesces 100 concurrent initial triggers and never expires a document snapshot', async () => {
    let now = 0;
    const gate = createCmsRefreshGate<number>(() => now);
    const load = vi.fn(async () => 42);
    await Promise.all(Array.from({ length: 100 }, () => gate.read(load, 'initial')));
    expect(load).toHaveBeenCalledTimes(1);
    await Promise.all(Array.from({ length: 100 }, () => gate.read(load, 'initial')));
    expect(load).toHaveBeenCalledTimes(1);
    now = 24 * 60 * 60_000;
    await gate.read(load, 'initial');
    expect(load).toHaveBeenCalledTimes(1);
    await gate.read(load, 'manual');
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
    for (let i = 0; i < 100; i++) await expect(gate.read(load, 'initial')).rejects.toThrow('quota exhausted');
    await expect(gate.read(load, 'manual')).rejects.toThrow('quota exhausted');
    await expect(gate.read(load, 'initial')).rejects.toThrow('quota exhausted');
    expect(load).toHaveBeenCalledTimes(1);
    now = 15 * 60_000;
    await expect(gate.read(load, 'initial')).rejects.toThrow('quota exhausted');
    expect(await gate.read(load, 'manual')).toBe(9);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('holds background reads after ordinary failure but preserves explicit retry', async () => {
    const gate = createCmsRefreshGate<number>(() => 0);
    const load = vi.fn<() => Promise<number>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(1);
    await expect(gate.read(load, 'initial')).rejects.toThrow('offline');
    for (let i = 0; i < 100; i++) await expect(gate.read(load, 'initial')).rejects.toThrow('offline');
    await expect(gate.read(load, 'initial')).rejects.toThrow('offline');
    expect(load).toHaveBeenCalledTimes(1);
    expect(await gate.read(load, 'manual')).toBe(1);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('waits for an earlier read then obtains fresh mandatory publication read-back', async () => {
    const gate = createCmsRefreshGate<number>();
    let resolve!: (value: number) => void;
    const before = gate.read(() => new Promise<number>(r => { resolve = r; }), 'initial');
    await Promise.resolve();
    const afterLoad = vi.fn(async () => 2);
    const after = gate.read(afterLoad, 'verify');
    expect(afterLoad).not.toHaveBeenCalled();
    resolve(1);
    expect(await before).toBe(1);
    expect(await after).toBe(2);
    expect(afterLoad).toHaveBeenCalledTimes(1);
  });

  it('schedules no timers or foreground listeners and makes no reads over 24 hours', async () => {
    vi.useFakeTimers();
    const gate = createCmsRefreshGate<number>();
    const load = vi.fn(async () => 1);
    await gate.read(load, 'initial');
    vi.advanceTimersByTime(24 * 60 * 60_000);
    for (let i = 0; i < 200; i++) { window.dispatchEvent(new Event('focus')); window.dispatchEvent(new Event('online')); document.dispatchEvent(new Event('visibilitychange')); }
    expect(load).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
