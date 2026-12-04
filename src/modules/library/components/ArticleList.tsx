import IconCheckCircle from '~icons/mingcute/check-circle-line';
import IconDotCircleFill from '~icons/mingcute/dot-circle-fill';
import IconDotCircle from '~icons/mingcute/dot-circle-line';
import IconMenu from '~icons/mingcute/menu-line';
import IconRefresh from '~icons/mingcute/refresh-2-line';
import type { ReactElement } from 'react';
import { ViewTransition, memo, useMemo } from 'react';

import { ArticleItem, type ArticleRowActions } from './ArticleListItem';
import { EmptyState, ErrorBanner, ListSkeleton } from './ArticleListStates';
import { createTitleFillObserver } from '../lib/titleFill';
import { FeedIcon } from '@/modules/feeds';
import { OverlayScroll } from '@/shared/components/OverlayScroll';
import { Hint } from '@/shared/components/Hint';
import { useSlowFlag } from '@/shared/hooks/useSlowFlag';
import { Button } from '@/shared/ui/button';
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
  /** `3/10` while a batch refresh runs; null when nothing is in flight. */
  refreshProgress: { done: number; total: number } | null;
  onRefreshFeed: () => void;
  onToggleUnreadOnly: () => void;
  onMarkAllRead: () => void;
  articles: ArticleRow[];
  loading: boolean;
  booting: boolean;
  generation: number;
  selectedId: string | null;
  hasFeeds: boolean;
  showFeedName: boolean;
  rowActions: ArticleRowActions;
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
  refreshProgress,
  onRefreshFeed,
  onToggleUnreadOnly,
  onMarkAllRead,
  articles,
  loading,
  booting,
  generation,
  selectedId,
  hasFeeds,
  showFeedName,
  rowActions,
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
  const showQuerySkeleton = useSlowFlag(loading, SKELETON_DELAY_MS);
  // The first list arrives after the shell has painted: an empty `articles` here
  // is not an empty library, so it must not borrow the empty-state copy ("no
  // feeds yet" would teach the wrong first step on every launch). Only the first
  // load counts — a scope switch keeps the previous answer, empty or not, until the
  // new list lands in a transition.
  const showBootSkeleton = booting;
  // A feed being filled right now has nothing to read yet: the empty state would
  // claim the feed is empty while the fetch is still running.
  const showRefreshSkeleton = refreshing && articles.length === 0;
  const showSkeleton = showBootSkeleton || showQuerySkeleton || showRefreshSkeleton;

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
        <Hint label={t('articles.openSidebar')}>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t('articles.openSidebar')}
            className="min-[768px]:hidden"
            onClick={onOpenSidebar}
          >
            <IconMenu aria-hidden className="size-[16px]" />
          </Button>
        </Hint>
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
        {/* A batch run is otherwise silent: ten feeds can take a minute and the only
            sign was one glyph turning. The counter is the progress, and it leaves with
            the last answer. */}
        {refreshProgress === null ? null : (
          <span
            aria-live="polite"
            className="shrink-0 text-[11px] text-muted-foreground tabular-nums"
          >
            {t('articles.refreshProgress', {
              done: refreshProgress.done,
              total: refreshProgress.total,
            })}
          </span>
        )}
        <div className="flex shrink-0 items-center gap-0.5">
          {feed ? (
            <Hint label={t('articles.refreshFeed')}>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t('articles.refreshFeed')}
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
            </Hint>
          ) : null}
          {canToggleUnread ? (
            <Hint label={t('articles.unreadOnly')}>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t('articles.unreadOnly')}
                aria-pressed={unreadOnly}
                onClick={onToggleUnreadOnly}
              >
                {unreadOnly ? (
                  <IconDotCircleFill aria-hidden className="size-[16px]" />
                ) : (
                  <IconDotCircle aria-hidden className="size-[16px]" />
                )}
              </Button>
            </Hint>
          ) : null}
          {canMarkAllRead ? (
            <Hint label={t('articles.markAllRead')}>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t('articles.markAllRead')}
                onClick={onMarkAllRead}
              >
                <IconCheckCircle aria-hidden className="size-[16px]" />
              </Button>
            </Hint>
          ) : null}
        </div>
      </header>

      {error ? <ErrorBanner error={error} onDismiss={onDismissError} /> : null}

      <ViewTransition key={generation} enter="quiet-fade-in" exit="quiet-fade-out" default="none">
        <div className="flex min-h-0 flex-1 flex-col">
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
                    actions={rowActions}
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
        </div>
      </ViewTransition>
    </section>
  );
}

export const ArticleList = memo(ArticleListView);
