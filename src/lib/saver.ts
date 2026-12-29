export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

/**
 * Debounced, strictly ordered saves.
 *
 * - Edits within `delay` ms collapse into one save of the latest value.
 * - Only one request is in flight. A value that arrives meanwhile waits and is
 *   sent when the first finishes, so a slow early request can never land after
 *   a later one and leave the server holding a stale value.
 * - `flush(true)` sends the pending value at once with keepalive, for pagehide:
 *   an edit made just before a refresh is not lost.
 */
export function createSaver<T>(
  send: (value: T, opts: { keepalive: boolean }) => Promise<unknown>,
  onState: (s: SaveState) => void,
  delay = 600,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: { value: T } | undefined;
  let inFlight = false;

  function pump(keepalive = false) {
    if (inFlight || !pending) return;
    const { value } = pending;
    pending = undefined;
    inFlight = true;
    onState('saving');
    send(value, { keepalive }).then(
      () => {
        inFlight = false;
        if (pending) pump();
        else onState('saved');
      },
      () => {
        inFlight = false;
        if (pending) pump();
        else onState('error');
      },
    );
  }

  return {
    schedule(value: T) {
      pending = { value };
      clearTimeout(timer);
      timer = setTimeout(() => pump(), delay);
    },
    flush(keepalive = false) {
      clearTimeout(timer);
      pump(keepalive);
    },
    get busy() {
      return inFlight || pending !== undefined;
    },
  };
}
