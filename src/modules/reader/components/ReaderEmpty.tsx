import IconBook from '~icons/mingcute/book-6-line';
import type { ReactElement } from 'react';

import { useI18n } from '@/shared/i18n';

export function ReaderEmpty({
  hasFeeds,
  listEmpty,
  loading,
}: {
  hasFeeds: boolean;
  listEmpty: boolean;
  loading: boolean;
}): ReactElement {
  const { t } = useI18n();

  const title = !hasFeeds
    ? t('reader.emptyTitleNoFeeds')
    : loading
      ? t('reader.loading')
      : listEmpty
        ? t('reader.emptyTitleEmptyView')
        : t('reader.emptyTitle');

  return (
    <>
      <div
        data-tauri-drag-region="deep"
        aria-hidden
        className="titlebar-inset titlebar-inset-when-overlay h-11 shrink-0 border-b border-border"
      />
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
        <span className="grid size-11 place-items-center rounded-full border border-border bg-muted text-muted-foreground">
          <IconBook aria-hidden className="size-[20px]" />
        </span>
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium">{title}</p>
          <p className="text-xs text-muted-foreground">
            {!hasFeeds
              ? t('reader.emptyHintNoFeeds')
              : listEmpty && !loading
                ? t('reader.emptyHintEmptyView')
                : t('reader.emptyHint')}
          </p>
        </div>
      </div>
    </>
  );
}
