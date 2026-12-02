import type { ReactElement } from 'react';

import { useI18n } from '@/shared/i18n';
import { Skeleton } from '@/shared/ui/skeleton';

const TONE = 'bg-border/70';

const PARAGRAPHS = [
  ['w-full', 'w-11/12', 'w-full', 'w-4/5', 'w-full'],
  ['w-full', 'w-10/12', 'w-full', 'w-3/4', 'w-2/3'],
  ['w-full', 'w-11/12', 'w-4/5', 'w-full', 'w-1/2'],
] as const;

export function ReaderSkeletonBody(): ReactElement {
  const { t } = useI18n();

  return (
    <div
      role="status"
      aria-label={t('reader.loading')}
      className="flex h-full w-full justify-center overflow-hidden bg-background px-8"
    >
      <div className="flex h-full w-full max-w-[44rem] flex-col justify-center py-10">
        <Skeleton className={`h-8 w-11/12 shrink-0 ${TONE}`} />
        <Skeleton className={`mt-3 h-8 w-2/3 shrink-0 ${TONE}`} />
        <Skeleton className={`mt-5 h-3 w-2/5 shrink-0 ${TONE}`} />
        <div className="mt-8 flex min-h-0 flex-1 flex-col gap-3">
          {PARAGRAPHS.map((lines, index) => (
            <div key={index} className="flex min-h-0 flex-1 flex-col justify-between gap-3">
              {lines.map((width) => (
                <Skeleton key={width} className={`min-h-2.5 flex-1 ${width} ${TONE}`} />
              ))}
            </div>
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
