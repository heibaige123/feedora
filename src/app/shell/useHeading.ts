import { useMemo } from 'react';

import type { CategorySummary, FeedSummary, TagSummary } from '@/shared/api/bindings';
import type { Selection } from '@/shared/lib/selection';
import { formatRelative } from '@/shared/lib/format';
import { useI18n } from '@/shared/i18n';

interface HeadingSource {
  selection: Selection;
  feeds: FeedSummary[];
  groups: CategorySummary[];
  tags: TagSummary[];
  lastSyncedAt: string | null;
}

interface Heading {
  title: string;
  subtitle: string | null;
  unread: number;
}

export function useHeading({
  selection,
  feeds,
  groups,
  tags,
  lastSyncedAt,
}: HeadingSource): Heading {
  const { locale, t } = useI18n();
  return useMemo(() => {
    const synced = lastSyncedAt
      ? t('articles.subtitle.synced', { when: formatRelative(lastSyncedAt, locale) })
      : null;
    const compose = (base: string | null): string | null =>
      base ? (synced ? `${base} · ${synced}` : base) : synced;

    let unread = feeds.reduce((sum, feed) => sum + feed.unread, 0);
    if (selection.kind === 'feed') {
      unread = feeds.find((item) => item.id === selection.feedId)?.unread ?? 0;
    } else if (selection.kind === 'category') {
      unread = groups.find((item) => item.id === selection.categoryId)?.unread ?? 0;
    } else if (selection.kind === 'tag') {
      unread = tags.find((item) => item.id === selection.tagId)?.unread ?? 0;
    } else if (selection.kind === 'ungrouped') {
      unread = feeds
        .filter((feed) => feed.categoryId === null)
        .reduce((sum, feed) => sum + feed.unread, 0);
    }

    if (selection.kind === 'feed') {
      const feed = feeds.find((item) => item.id === selection.feedId);
      return {
        title: feed?.title ?? t('articles.feedFallback'),
        subtitle: compose(feed?.isPaused ? t('sidebar.paused') : (feed?.siteUrl ?? null)),
        unread,
      };
    }
    if (selection.kind === 'category') {
      const group = groups.find((item) => item.id === selection.categoryId);
      return {
        title: group?.name ?? t('articles.groupFallback'),
        subtitle: compose(group ? t('articles.subtitle.feeds', { count: group.feedCount }) : null),
        unread,
      };
    }
    if (selection.kind === 'tag') {
      const tag = tags.find((item) => item.id === selection.tagId);
      return {
        title: tag ? `#${tag.name}` : t('articles.tagFallback'),
        subtitle: compose(tag ? t('articles.subtitle.feeds', { count: tag.feedCount }) : null),
        unread,
      };
    }
    if (selection.kind === 'ungrouped') {
      const count = feeds.filter((feed) => feed.categoryId === null).length;
      return {
        title: t('sidebar.ungrouped'),
        subtitle: compose(t('articles.subtitle.feeds', { count })),
        unread,
      };
    }
    return { title: t(`articles.title.${selection.view}`), subtitle: compose(null), unread };
  }, [selection, feeds, groups, tags, lastSyncedAt, locale, t]);
}
