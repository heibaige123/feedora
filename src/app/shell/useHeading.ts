import { useMemo } from 'react';

import type { FeedSummary, TagSummary } from '@/shared/api/bindings';
import type { Selection } from '@/shared/lib/selection';
import { formatRelative } from '@/shared/lib/format';
import { useI18n } from '@/shared/i18n';

interface HeadingSource {
  selection: Selection;
  feeds: FeedSummary[];
  tags: TagSummary[];
  lastSyncedAt: string | null;
}

export interface Heading {
  title: string;
  subtitle: string | null;
  unread: number;
}

export function useHeading({ selection, feeds, tags, lastSyncedAt }: HeadingSource): Heading {
  const { locale, t } = useI18n();
  return useMemo(() => {
    const tagsById = new Map(tags.map((tag) => [tag.id, tag]));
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
    } else if (selection.kind === 'tags') {
      unread = selectedTags.reduce((sum, tag) => sum + tag.unread, 0);
    }

    if (selection.kind === 'feed') {
      const feed = feeds.find((item) => item.id === selection.feedId);
      return {
        title: feed?.title ?? t('articles.feedFallback'),
        subtitle: compose(feed?.siteUrl ?? null),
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
    return { title: t(`articles.title.${selection.view}`), subtitle: compose(null), unread };
  }, [selection, feeds, tags, lastSyncedAt, locale, t]);
}
