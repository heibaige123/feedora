import * as api from '@/shared/api/api';

const resolved = new Map<string, string | null>();
const inflight = new Map<string, Promise<string | null>>();

// The sidebar renders every row at once, and each lookup can cost the Rust side
// a handful of network requests. Four at a time keeps a launch from becoming a
// hundred parallel requests to sites we do not own.
const MAX_PARALLEL = 4;
let active = 0;
const waiting: Array<() => void> = [];

async function withSlot<T>(task: () => Promise<T>): Promise<T> {
  if (active >= MAX_PARALLEL) {
    // The waiter inherits the slot of whichever task finishes next.
    await new Promise<void>((release) => waiting.push(release));
  } else {
    active += 1;
  }
  try {
    return await task();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active -= 1;
  }
}

export function cachedFeedIcon(feedId: string): string | null | undefined {
  return resolved.get(feedId);
}

export function loadFeedIcon(feedId: string): Promise<string | null> {
  const cached = resolved.get(feedId);
  if (cached !== undefined) return Promise.resolve(cached);
  const pending = inflight.get(feedId);
  if (pending) return pending;

  const promise = withSlot(() => api.feedIcon(feedId))
    .catch(() => null)
    .then((icon) => {
      resolved.set(feedId, icon);
      return icon;
    })
    .finally(() => {
      inflight.delete(feedId);
    });

  inflight.set(feedId, promise);
  return promise;
}

export function resetFeedIcons(): void {
  resolved.clear();
  inflight.clear();
}
