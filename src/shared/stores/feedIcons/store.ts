import * as api from '@/shared/api/api';

const resolved = new Map<string, string | null>();
const inflight = new Map<string, Promise<string | null>>();

export function cachedFeedIcon(feedId: string): string | null | undefined {
  return resolved.get(feedId);
}

export function loadFeedIcon(feedId: string): Promise<string | null> {
  const cached = resolved.get(feedId);
  if (cached !== undefined) return Promise.resolve(cached);
  const pending = inflight.get(feedId);
  if (pending) return pending;

  const promise = api
    .feedIcon(feedId)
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
