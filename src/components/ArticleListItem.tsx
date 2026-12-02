import type { ReactElement } from 'react';

import { cn } from '@/lib/utils';
import { formatRelative } from '@/lib/format';
import { useI18n } from '@/i18n';
import type { ArticleRow } from '@/bindings';

interface ArticleItemProps {
  article: ArticleRow;
  showFeedName: boolean;
  active: boolean;
  onOpen: (id: string) => void;
}

export function ArticleItem({
  article,
  showFeedName,
  active,
  onOpen,
}: ArticleItemProps): ReactElement {
  const { t, locale } = useI18n();
  const timestamp = article.publishedAt ?? article.firstSeenAt;

  return (
    <li className="border-b border-border/70 last:border-b-0">
      <button
        type="button"
        onClick={() => onOpen(article.id)}
        aria-current={active ? 'true' : undefined}
        className={cn(
          'article-row block w-full cursor-default px-4 pb-3 pt-2.5 text-left',
          'hover:bg-accent/70 focus-visible:bg-accent/70',
          'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none',
          active && 'bg-accent',
        )}
      >
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          {showFeedName ? (
            <>
              <span className="truncate">
                {article.feedTitle ?? article.siteName ?? t('articles.unknownSource')}
              </span>
              <span aria-hidden>·</span>
            </>
          ) : null}
          <time dateTime={timestamp} className="shrink-0">
            {formatRelative(timestamp, locale)}
          </time>
        </div>

        <h2
          className={cn(
            'mt-1 line-clamp-2 text-[13px] leading-snug',
            article.isRead ? 'font-normal text-muted-foreground' : 'font-medium text-foreground',
          )}
        >
          {article.title}
        </h2>

        {article.summary ? (
          <p className="mt-1 line-clamp-1 text-xs leading-relaxed text-muted-foreground">
            {article.summary}
          </p>
        ) : null}
      </button>
    </li>
  );
}
