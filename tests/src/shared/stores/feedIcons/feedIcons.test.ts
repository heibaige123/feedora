import { beforeEach, describe, expect, it, vi } from 'vitest';

const feedIcon = vi.fn<(feedId: string) => Promise<string | null>>();

vi.mock('@/shared/api/api', () => ({
  feedIcon: (feedId: string) => feedIcon(feedId),
}));

async function loadStore() {
  vi.resetModules();
  return import('@/shared/stores/feedIcons/store');
}

/** Counts how many lookups are in flight so the cap can be asserted. */
function trackPending() {
  let open = 0;
  let peak = 0;
  feedIcon.mockImplementation(async (feedId) => {
    open += 1;
    peak = Math.max(peak, open);
    await Promise.resolve();
    open -= 1;
    return `data:${feedId}`;
  });
  return () => peak;
}

beforeEach(() => {
  feedIcon.mockReset();
});

describe('loadFeedIcon', () => {
  it('caps concurrent lookups and finishes every row', async () => {
    const store = await loadStore();
    const peak = trackPending();

    const loads = Array.from({ length: 10 }, (_, index) => store.loadFeedIcon(`feed-${index}`));
    expect(peak()).toBe(4);

    const icons = await Promise.all(loads);
    expect(icons).toHaveLength(10);
    expect(icons[0]).toBe('data:feed-0');
    expect(peak()).toBe(4);
    expect(store.cachedFeedIcon('feed-9')).toBe('data:feed-9');
  });

  it('shares one request per feed and remembers the answer', async () => {
    const store = await loadStore();
    let release: ((icon: string | null) => void) | undefined;
    feedIcon.mockImplementation(
      () =>
        new Promise<string | null>((resolve) => {
          release = resolve;
        }),
    );

    const first = store.loadFeedIcon('feed-a');
    const second = store.loadFeedIcon('feed-a');
    await Promise.resolve();
    expect(feedIcon).toHaveBeenCalledTimes(1);

    release?.(null);
    expect(await first).toBeNull();
    expect(await second).toBeNull();
    expect(store.cachedFeedIcon('feed-a')).toBeNull();

    await store.loadFeedIcon('feed-a');
    expect(feedIcon).toHaveBeenCalledTimes(1);
  });

  it('treats a failed lookup as no icon', async () => {
    const store = await loadStore();
    feedIcon.mockRejectedValue(new Error('network'));

    expect(await store.loadFeedIcon('feed-b')).toBeNull();
    expect(store.cachedFeedIcon('feed-b')).toBeNull();
  });
});
