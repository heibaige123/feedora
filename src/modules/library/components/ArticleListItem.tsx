import IconCheckCircle from '~icons/mingcute/check-circle-line';
import IconDotCircle from '~icons/mingcute/dot-circle-line';
import IconExternal from '~icons/mingcute/external-link-line';
import IconRefresh from '~icons/mingcute/refresh-2-line';
import IconStarFill from '~icons/mingcute/star-fill';
import IconStarLine from '~icons/mingcute/star-line';
import { memo, useLayoutEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';

import type { TitleFillObserver } from '../lib/titleFill';
import type { ReadTarget, StarTarget } from '../hooks/useReading';
import { formatRelative } from '@/shared/lib/format';
import { cn } from '@/shared/lib/utils';
import { openContextMenuOnKey } from '@/shared/lib/contextMenuKeyboard';
import { openExternal } from '@/shared/lib/open';
import { useI18n } from '@/shared/i18n';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/shared/ui/context-menu';
import type { ArticleRow } from '@/shared/api/bindings';

export interface ArticleRowActions {
  onToggleStar: (target: StarTarget) => Promise<void>;
  onToggleRead: (target: ReadTarget) => Promise<void>;
  onRegenerateSummary: (articleId: string) => Promise<void>;
}

interface ArticleItemProps {
  article: ArticleRow;
  showFeedName: boolean;
  active: boolean;
  observeFill: TitleFillObserver;
  actions: ArticleRowActions;
  onOpen: (id: string) => void;
}

function ArticleItemView({
  article,
  showFeedName,
  active,
  observeFill,
  actions,
  onOpen,
}: ArticleItemProps): ReactElement {
  const { t, locale } = useI18n();
  const timestamp = article.publishedAt ?? article.firstSeenAt;
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const [titleFillsThreeLines, setTitleFillsThreeLines] = useState(false);

  useLayoutEffect(() => {
    const node = titleRef.current;
    if (!node) return undefined;
    return observeFill(node, setTitleFillsThreeLines);
  }, [article.title, observeFill]);

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={
          <li
            className="article-item border-b border-border/70 last:border-b-0"
            onKeyDown={openContextMenuOnKey}
          />
        }
      >
        <button
          type="button"
          onClick={() => onOpen(article.id)}
          aria-current={active ? 'true' : undefined}
          className={cn(
            'article-row block w-full cursor-default px-4 pt-2.5 pb-3 text-left',
            'hover:bg-accent/70 focus-visible:bg-accent/70',
            'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset',
            active && 'bg-accent',
          )}
        >
          <div className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
            {showFeedName ? (
              <>
                <span className="truncate">
                  {article.feedTitle ?? article.siteName ?? t('articles.unknownSource')}
                </span>
                <span aria-hidden>·</span>
              </>
            ) : null}
            {titleFillsThreeLines && article.author ? (
              <>
                <span className="truncate">{article.author}</span>
                <span aria-hidden>·</span>
              </>
            ) : null}
            <time dateTime={timestamp} className="shrink-0">
              {formatRelative(timestamp, locale)}
            </time>
          </div>

          <h2
            ref={titleRef}
            className={cn(
              'mt-1 line-clamp-3 text-[13px] leading-snug',
              article.isRead ? 'font-normal text-muted-foreground' : 'font-medium text-foreground',
            )}
          >
            {article.title}
          </h2>

          {!titleFillsThreeLines && article.summary ? (
            <p className="mt-1 line-clamp-1 text-xs leading-relaxed text-muted-foreground">
              {article.summary}
            </p>
          ) : null}
        </button>
      </ContextMenuTrigger>

      <ContextMenuContent className="w-52">
        <ContextMenuItem onClick={() => void actions.onToggleStar(article)}>
          {article.isStarred ? (
            <IconStarFill aria-hidden className="size-[15px] text-primary" />
          ) : (
            <IconStarLine aria-hidden className="size-[15px]" />
          )}
          {article.isStarred ? t('reader.unstar') : t('reader.star')}
        </ContextMenuItem>
        <ContextMenuItem
          disabled={!article.url}
          onClick={() => {
            if (article.url) void openExternal(article.url);
          }}
        >
          <IconExternal aria-hidden className="size-[15px]" />
          {t('articles.menu.openExternal')}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => void actions.onRegenerateSummary(article.id)}>
          <IconRefresh aria-hidden className="size-[15px]" />
          {t('articles.menu.regenerateSummary')}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => void actions.onToggleRead(article)}>
          {article.isRead ? (
            <IconDotCircle aria-hidden className="size-[15px]" />
          ) : (
            <IconCheckCircle aria-hidden className="size-[15px]" />
          )}
          {article.isRead ? t('articles.markUnread') : t('articles.markRead')}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

export const ArticleItem = memo(ArticleItemView);
