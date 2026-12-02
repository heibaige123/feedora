import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';

import { formatRelative } from '@/shared/lib/format';
import { cn } from '@/shared/lib/utils';
import { useI18n } from '@/shared/i18n';
import type { ArticleRow } from '@/shared/api/bindings';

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
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const [titleFillsThreeLines, setTitleFillsThreeLines] = useState(false);

  useLayoutEffect(() => {
    const node = titleRef.current;
    if (!node) return undefined;

    const measure = (): void => {
      const style = getComputedStyle(node);
      const lineHeight = Number.parseFloat(style.lineHeight);
      const fontSize = Number.parseFloat(style.fontSize);
      const unit = lineHeight > 0 ? lineHeight : fontSize * 1.25;
      setTitleFillsThreeLines(Math.round(node.clientHeight / unit) >= 3);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [article.title]);

  return (
    <li className="border-b border-border/70 last:border-b-0">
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
    </li>
  );
}
