import IconPreview from '~icons/tabler/browser';
import IconExternal from '~icons/tabler/external-link';
import type { ReactElement } from 'react';

import { OverlayScroll } from '@/shared/components/OverlayScroll';
import { Button } from '@/shared/ui/button';
import { formatDateTime } from '@/shared/lib/format';
import { openExternal } from '@/shared/lib/open';
import type { ArticleDetail } from '@/shared/api/bindings';
import { useI18n } from '@/shared/i18n';

export function MissingBody({
  detail,
  pending = false,
  onPreview,
}: {
  detail: ArticleDetail;
  /** The core is fetching the page right now: the text is still coming. */
  pending?: boolean;
  onPreview: () => void;
}): ReactElement {
  const { t, locale } = useI18n();

  return (
    <OverlayScroll
      className="min-h-0 flex-1"
      contentClassName="flex min-h-full flex-col justify-center"
    >
      <div data-reader-summary="" className="mx-auto w-full max-w-[34rem] px-8 py-12 select-text">
        <h1 className="text-2xl leading-snug font-semibold tracking-tight">{detail.title}</h1>
        <p className="mt-2 text-xs text-muted-foreground">
          {detail.author ?? ''}
          {detail.author ? ' · ' : ''}
          {formatDateTime(detail.publishedAt ?? detail.firstSeenAt, locale)}
        </p>
        {detail.summary ? (
          <p className="mt-6 text-[15px] leading-relaxed whitespace-pre-line">{detail.summary}</p>
        ) : null}
        <p
          className="mt-6 text-xs leading-relaxed text-muted-foreground"
          {...(pending ? { role: 'status' } : {})}
        >
          {pending ? t('reader.fetchingBody') : t('reader.missingBody')}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {detail.url ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={onPreview}
            >
              <IconPreview aria-hidden className="size-[15px]" />
              {t('reader.missingPreview')}
            </Button>
          ) : null}
          {detail.url ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-1.5"
              onClick={() => {
                if (detail.url) void openExternal(detail.url);
              }}
            >
              <IconExternal aria-hidden className="size-[15px]" />
              {t('reader.openExternal')}
            </Button>
          ) : null}
        </div>
      </div>
    </OverlayScroll>
  );
}
