import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createSaver } from './saver';
import type { SaveState } from './saver';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** A fake server whose responses we release by hand, in any order. */
function fakeServer() {
  const calls: { value: number; keepalive: boolean; resolve: () => void; reject: () => void }[] = [];
  let stored: number | undefined;
  const send = (value: number, { keepalive }: { keepalive: boolean }) =>
    new Promise<void>((resolve, reject) => {
      calls.push({ value, keepalive, resolve: () => { stored = value; resolve(); }, reject });
    });
  return { send, calls, get stored() { return stored; } };
}

describe('createSaver', () => {
  it('collapses quick edits into one save of the last value', async () => {
    const s = fakeServer();
    const saver = createSaver(s.send, () => {});
    saver.schedule(1); saver.schedule(2); saver.schedule(3);
    await vi.advanceTimersByTimeAsync(600);
    expect(s.calls.map((c) => c.value)).toEqual([3]);
  });

  it('never lets a slow early save land after a later one', async () => {
    const s = fakeServer();
    const states: SaveState[] = [];
    const saver = createSaver(s.send, (x) => states.push(x));
    saver.schedule(6);
    await vi.advanceTimersByTimeAsync(600);      // PUT 6 in flight, slow
    saver.schedule(7);
    await vi.advanceTimersByTimeAsync(600);      // 7 must wait, not race
    expect(s.calls.map((c) => c.value)).toEqual([6]);
    s.calls[0].resolve();                        // 6 lands
    await vi.advanceTimersByTimeAsync(0);
    expect(s.calls.map((c) => c.value)).toEqual([6, 7]);
    s.calls[1].resolve();                        // 7 lands last
    await vi.advanceTimersByTimeAsync(0);
    expect(s.stored).toBe(7);
    expect(states.at(-1)).toBe('saved');
  });

  it('still sends the queued value when the earlier save fails', async () => {
    const s = fakeServer();
    const states: SaveState[] = [];
    const saver = createSaver(s.send, (x) => states.push(x));
    saver.schedule(1);
    await vi.advanceTimersByTimeAsync(600);
    saver.schedule(2);
    s.calls[0].reject();
    await vi.advanceTimersByTimeAsync(600);
    expect(s.calls.map((c) => c.value)).toEqual([1, 2]);
    s.calls[1].resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(states.at(-1)).toBe('saved');
  });

  it('reports an error when the last save fails', async () => {
    const s = fakeServer();
    const states: SaveState[] = [];
    const saver = createSaver(s.send, (x) => states.push(x));
    saver.schedule(1);
    await vi.advanceTimersByTimeAsync(600);
    s.calls[0].reject();
    await vi.advanceTimersByTimeAsync(0);
    expect(states.at(-1)).toBe('error');
  });

  it('flushes a pending edit immediately with keepalive (page about to unload)', () => {
    const s = fakeServer();
    const saver = createSaver(s.send, () => {});
    saver.schedule(9);
    saver.flush(true);
    expect(s.calls).toHaveLength(1);
    expect(s.calls[0]).toMatchObject({ value: 9, keepalive: true });
  });

  it('flush does nothing when there is nothing pending', () => {
    const s = fakeServer();
    createSaver(s.send, () => {}).flush(true);
    expect(s.calls).toHaveLength(0);
  });
});
