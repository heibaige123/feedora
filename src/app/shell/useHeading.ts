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

export interface Heading {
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
    const tagsById = new Map(tags.map((tag) => [tag.id, tag]));
    const ungroupedFeeds = feeds.filter((feed) => feed.categoryId === null);
    const selectedTags =
      selection.kind === 'tags'
        ? selection.tagIds
            .map((id) => tagsById.get(id))
            .filter((tag): tag is TagSummary => tag !== undefined)
        : [];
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
    } else if (selection.kind === 'tags') {
      unread = selectedTags.reduce((sum, tag) => sum + tag.unread, 0);
    } else if (selection.kind === 'ungrouped') {
      unread = ungroupedFeeds.reduce((sum, feed) => sum + feed.unread, 0);
    }

    if (selection.kind === 'feed') {
      const feed = feeds.find((item) => item.id === selection.feedId);
      return {
        title: feed?.title ?? t('articles.feedFallback'),
        subtitle: compose(feed?.siteUrl ?? null),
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
    if (selection.kind === 'tags') {
      return {
        title:
          selectedTags.length > 0
            ? selectedTags.map((tag) => `#${tag.name}`).join(' ')
            : t('articles.tagFallback'),
        subtitle: compose(
          selectedTags.length > 1
            ? t('articles.subtitle.tags', { count: selectedTags.length })
            : null,
        ),
        unread,
      };
    }
    if (selection.kind === 'ungrouped') {
      return {
        title: t('sidebar.ungrouped'),
        subtitle: compose(t('articles.subtitle.feeds', { count: ungroupedFeeds.length })),
        unread,
      };
    }
    return { title: t(`articles.title.${selection.view}`), subtitle: compose(null), unread };
  }, [selection, feeds, groups, tags, lastSyncedAt, locale, t]);
}
