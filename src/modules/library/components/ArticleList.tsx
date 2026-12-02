import IconAdd from '~icons/mingcute/add-line';
import IconCheckCircle from '~icons/mingcute/check-circle-line';
import IconClose from '~icons/mingcute/close-line';
import IconDotCircleFill from '~icons/mingcute/dot-circle-fill';
import IconDotCircle from '~icons/mingcute/dot-circle-line';
import IconInbox from '~icons/mingcute/inbox-line';
import IconMenu from '~icons/mingcute/menu-line';
import IconRefresh from '~icons/mingcute/refresh-2-line';
import IconWarning from '~icons/mingcute/warning-line';
import type { ReactElement } from 'react';
import { memo, useMemo } from 'react';

import { ArticleItem } from './ArticleListItem';
import { createTitleFillObserver } from '../lib/titleFill';
import { FeedIcon } from '@/modules/feeds';
import { OverlayScroll } from '@/shared/components/OverlayScroll';
import { useSlowFlag } from '@/shared/hooks/useSlowFlag';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import { useI18n } from '@/shared/i18n';
import { cn } from '@/shared/lib/utils';
import type { AppError, ArticleRow, FeedSummary } from '@/shared/api/bindings';

const SKELETON_DELAY_MS = 150;

interface ArticleListProps {
  title: string;
  subtitle: string | null;
  feed: FeedSummary | null;
  feedFailed: boolean;
  unreadOnly: boolean;
  canToggleUnread: boolean;
  canMarkAllRead: boolean;
  refreshing: boolean;
  onRefreshFeed: () => void;
  onToggleUnreadOnly: () => void;
  onMarkAllRead: () => void;
  articles: ArticleRow[];
  loading: boolean;
  selectedId: string | null;
  hasFeeds: boolean;
  showFeedName: boolean;
  onOpen: (id: string) => void;
  onAddFeed: () => void;
  onOpenSidebar: () => void;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  error: AppError | null;
  onDismissError: () => void;
}

function ArticleListView({
  title,
  subtitle,
  feed,
  feedFailed,
  unreadOnly,
  canToggleUnread,
  canMarkAllRead,
  refreshing,
  onRefreshFeed,
  onToggleUnreadOnly,
  onMarkAllRead,
  articles,
  loading,
  selectedId,
  hasFeeds,
  showFeedName,
  onOpen,
  onAddFeed,
  onOpenSidebar,
  hasMore,
  loadingMore,
  onLoadMore,
  error,
  onDismissError,
}: ArticleListProps): ReactElement {
  const { t } = useI18n();
  const observeFill = useMemo(() => createTitleFillObserver(), []);
  // A scope switch resolves locally in a few milliseconds; the rows stay until the
  // new list lands, so the skeleton only shows up when the query is actually slow.
  const showSkeleton = useSlowFlag(loading, SKELETON_DELAY_MS);

  return (
    <section
      id="article-list"
      tabIndex={-1}
      aria-label={t('articles.sectionLabel')}
      className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-background outline-none"
    >
      <header
        data-tauri-drag-region="deep"
        className="titlebar-inset titlebar-inset-when-sidebar-hidden touch-bar flex h-11 shrink-0 items-center gap-2 border-b border-border pr-2"
      >
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('articles.openSidebar')}
          title={t('articles.sidebar')}
          className="min-[768px]:hidden"
          onClick={onOpenSidebar}
        >
          <IconMenu aria-hidden className="size-[16px]" />
        </Button>
        {feed ? (
          <FeedIcon
            feedId={feed.id}
            title={feed.title}
            declaredUrl={feed.iconUrl}
            failed={feedFailed}
            className="size-5"
          />
        ) : null}
        <h1 className="min-w-0 flex-1 truncate text-sm font-semibold" title={subtitle ?? title}>
          {title}
        </h1>
        <div className="flex shrink-0 items-center gap-0.5">
          {feed ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t('articles.refreshFeed')}
              title={t('articles.refreshFeed')}
              aria-busy={refreshing || undefined}
              disabled={refreshing}
              focusableWhenDisabled={refreshing}
              className={cn(refreshing && 'cursor-progress')}
              onClick={onRefreshFeed}
            >
              <IconRefresh
                aria-hidden
                className={cn('size-[16px]', refreshing && 'refresh-busy')}
              />
            </Button>
          ) : null}
          {canToggleUnread ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t('articles.unreadOnly')}
              title={t('articles.unreadOnly')}
              aria-pressed={unreadOnly}
              onClick={onToggleUnreadOnly}
            >
              {unreadOnly ? (
                <IconDotCircleFill aria-hidden className="size-[16px]" />
              ) : (
                <IconDotCircle aria-hidden className="size-[16px]" />
              )}
            </Button>
          ) : null}
          {canMarkAllRead ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t('articles.markAllRead')}
              title={t('articles.markAllRead')}
              onClick={onMarkAllRead}
            >
              <IconCheckCircle aria-hidden className="size-[16px]" />
            </Button>
          ) : null}
        </div>
      </header>

      {error ? <ErrorBanner error={error} onDismiss={onDismissError} /> : null}

      {showSkeleton ? (
        <ListSkeleton />
      ) : articles.length === 0 ? (
        <EmptyState hasFeeds={hasFeeds} onAddFeed={onAddFeed} />
      ) : (
        <OverlayScroll className="min-h-0 flex-1">
          <ul aria-label={t('articles.listLabel')}>
            {articles.map((article) => (
              <ArticleItem
                key={article.id}
                article={article}
                showFeedName={showFeedName}
                active={article.id === selectedId}
                observeFill={observeFill}
                onOpen={onOpen}
              />
            ))}
          </ul>
          {hasMore ? (
            <div className="px-4 py-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full"
                disabled={loadingMore}
                onClick={onLoadMore}
              >
                {loadingMore ? t('articles.loading') : t('articles.loadMore')}
              </Button>
            </div>
          ) : null}
        </OverlayScroll>
      )}
    </section>
  );
}

function ErrorBanner({
  error,
  onDismiss,
}: {
  error: AppError;
  onDismiss: () => void;
}): ReactElement {
  const { t } = useI18n();

  return (
    <div
      role="alert"
      className="flex shrink-0 items-start gap-2 border-b border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
    >
      <IconWarning aria-hidden className="mt-0.5 size-[15px] shrink-0" />
      <p className="min-w-0 flex-1 leading-relaxed wrap-break-word select-text">
        {error.userMessage}
      </p>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={t('articles.dismissError')}
        title={t('articles.dismissError')}
        className="-my-1 -mr-1 shrink-0 text-destructive hover:bg-destructive/15 hover:text-destructive"
        onClick={onDismiss}
      >
        <IconClose aria-hidden className="size-[15px]" />
      </Button>
    </div>
  );
}

function ListSkeleton(): ReactElement {
  const { t } = useI18n();

  return (
    <div
      aria-busy="true"
      aria-label={t('articles.loadingList')}
      className="flex min-h-0 flex-1 flex-col justify-center gap-4 p-4"
    >
      {[0, 1, 2, 3, 4].map((row) => (
        <div key={row} className="flex flex-col gap-2">
          <Skeleton className="h-2.5 w-24 bg-border/70" />
          <Skeleton className="h-3.5 w-full bg-border/70" />
          <Skeleton className="h-3 w-4/5 bg-border/70" />
        </div>
      ))}
    </div>
  );
}

function EmptyState({
  hasFeeds,
  onAddFeed,
}: {
  hasFeeds: boolean;
  onAddFeed: () => void;
}): ReactElement {
  const { t } = useI18n();

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
      <span className="grid size-10 place-items-center rounded-full border border-border bg-muted text-muted-foreground">
        <IconInbox aria-hidden className="size-[18px]" />
      </span>
      <p className="text-sm font-medium">
        {hasFeeds ? t('articles.empty.hasFeeds.title') : t('articles.empty.noFeeds.title')}
      </p>
      <p className="max-w-[26ch] text-xs leading-relaxed text-balance text-muted-foreground">
        {hasFeeds ? t('articles.empty.hasFeeds.body') : t('articles.empty.noFeeds.body')}
      </p>
      {hasFeeds ? null : (
        <Button type="button" size="sm" className="gap-1.5" onClick={onAddFeed}>
          <IconAdd aria-hidden className="size-[16px]" />
          {t('sidebar.addFeed')}
        </Button>
      )}
    </div>
  );
}

export const ArticleList = memo(ArticleListView);
