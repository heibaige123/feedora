import type { ReactElement } from 'react';

import { useI18n } from '@/shared/i18n';
import { Skeleton } from '@/shared/ui/skeleton';

const TONE = 'bg-border/70';

const PARAGRAPH_WIDTHS = ['w-full', 'w-11/12', 'w-full', 'w-4/5', 'w-full', 'w-2/3'] as const;

export function ReaderSkeletonBody(): ReactElement {
  const { t } = useI18n();

  return (
    <div
      role="status"
      aria-label={t('reader.loading')}
      className="h-full w-full overflow-hidden bg-background"
    >
      <div className="mx-auto flex w-full max-w-[44rem] flex-col gap-3 px-8 pt-7">
        <Skeleton className={`h-7 w-11/12 ${TONE}`} />
        <Skeleton className={`h-7 w-2/3 ${TONE}`} />
        <Skeleton className={`mt-2 h-3 w-2/5 ${TONE}`} />
        <div className="mt-6 flex flex-col gap-3">
          {PARAGRAPH_WIDTHS.map((width) => (
            <Skeleton key={width} className={`h-3.5 ${width} ${TONE}`} />
          ))}
        </div>
      </div>
    </div>
  );
}

export function ReaderSkeleton(): ReactElement {
  return (
    <>
      <div
        data-tauri-drag-region="deep"
        aria-hidden
        className="titlebar-inset titlebar-inset-when-overlay h-11 shrink-0 border-b border-border"
      />
      <div className="min-h-0 flex-1">
        <ReaderSkeletonBody />
      </div>
    </>
  );
}
