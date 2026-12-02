import { useMemo } from 'react';

import type { CategorySummary, FeedSummary, TagSummary } from '@/bindings';
import type { Selection } from '@/lib/selection';
import { formatRelative } from '@/lib/format';
import { useI18n } from '@/i18n';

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

    if (selection.kind === 'feed') {
      const feed = feeds.find((item) => item.id === selection.feedId);
      return {
        title: feed?.title ?? t('articles.feedFallback'),
        subtitle: compose(feed?.isPaused ? t('sidebar.paused') : (feed?.siteUrl ?? null)),
      };
    }
    if (selection.kind === 'category') {
      const group = groups.find((item) => item.id === selection.categoryId);
      return {
        title: group?.name ?? t('articles.groupFallback'),
        subtitle: compose(group ? t('articles.subtitle.feeds', { count: group.feedCount }) : null),
      };
    }
    if (selection.kind === 'tag') {
      const tag = tags.find((item) => item.id === selection.tagId);
      return {
        title: tag ? `#${tag.name}` : t('articles.tagFallback'),
        subtitle: compose(tag ? t('articles.subtitle.feeds', { count: tag.feedCount }) : null),
      };
    }
    return { title: t(`articles.title.${selection.view}`), subtitle: compose(null) };
  }, [selection, feeds, groups, tags, lastSyncedAt, locale, t]);
}
