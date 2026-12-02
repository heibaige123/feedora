import type { ReactElement } from 'react';

import type { ArticleDetail } from '@/shared/api/bindings';
import { formatDateTime } from '@/shared/lib/format';
import { useI18n } from '@/shared/i18n';

export function ReaderMeta({
  detail,
  minutes,
  error,
}: {
  detail: ArticleDetail;
  minutes: number | null;
  error: string | null;
}): ReactElement {
  const { locale, t } = useI18n();

  return (
    <p className="truncate text-xs text-muted-foreground">
      {error ? <span className="select-text text-destructive">{error}</span> : null}
      <span className="hidden sm:inline">
        {detail.feedTitle ?? detail.siteName ?? t('reader.unknownFeed')}
      </span>
      {minutes !== null ? (
        <>
          <span aria-hidden className="hidden sm:inline">
            {' · '}
          </span>
          {t('reader.readingTime', { minutes })}
        </>
      ) : null}
      <span aria-hidden className="hidden sm:inline">
        {' · '}
      </span>
      <span className="hidden sm:inline">
        {formatDateTime(detail.publishedAt ?? detail.firstSeenAt, locale)}
      </span>
    </p>
  );
}
