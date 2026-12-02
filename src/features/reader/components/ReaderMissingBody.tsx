import IconPreview from '~icons/mingcute/app-window-line';
import IconExternal from '~icons/mingcute/external-link-line';
import type { ReactElement } from 'react';

import { OverlayScroll } from '@/shared/components/OverlayScroll';
import { Button } from '@/shared/ui/button';
import { formatDateTime } from '@/shared/lib/format';
import { openExternal } from '@/shared/lib/open';
import type { ArticleDetail } from '@/shared/api/bindings';
import { useI18n } from '@/shared/i18n';

export function MissingBody({
  detail,
  onPreview,
}: {
  detail: ArticleDetail;
  onPreview: () => void;
}): ReactElement {
  const { t, locale } = useI18n();

  return (
    <OverlayScroll className="min-h-0 flex-1">
      <div className="mx-auto w-full max-w-[44rem] select-text px-8 pt-8 pb-20">
        <h1 className="text-2xl font-semibold leading-snug tracking-tight">{detail.title}</h1>
        <p className="mt-2 text-xs text-muted-foreground">
          {detail.author ?? ''}
          {detail.author ? ' · ' : ''}
          {formatDateTime(detail.publishedAt ?? detail.firstSeenAt, locale)}
        </p>
        <p className="mt-6 rounded-md border border-border bg-card px-4 py-3 text-xs leading-relaxed text-muted-foreground">
          {t('reader.missingBody')}
        </p>
        {detail.summary ? (
          <p className="mt-5 whitespace-pre-line text-[15px] leading-relaxed">{detail.summary}</p>
        ) : null}
        {detail.url ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-5 mr-2 gap-1.5"
            onClick={onPreview}
          >
            <IconPreview aria-hidden className="size-[15px]" />
            {t('reader.missingPreview')}
          </Button>
        ) : null}
        {detail.url ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-5 gap-1.5"
            onClick={() => {
              if (detail.url) void openExternal(detail.url);
            }}
          >
            <IconExternal aria-hidden className="size-[15px]" />
            {t('reader.openExternal')}
          </Button>
        ) : null}
      </div>
    </OverlayScroll>
  );
}
