import IconAdd from '~icons/mingcute/add-line';
import IconClose from '~icons/mingcute/close-line';
import IconInbox from '~icons/mingcute/inbox-line';
import IconWarning from '~icons/mingcute/warning-line';
import type { ReactElement } from 'react';

import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';
import { useI18n } from '@/shared/i18n';
import type { AppError } from '@/shared/api/bindings';

export function ErrorBanner({
  error,
  onDismiss,
}: {
  error: AppError;
  onDismiss: () => void;
}): ReactElement {
  const { t } = useI18n();

  return (
    <div
      role="alert"
      className="flex shrink-0 items-start gap-2 border-b border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
    >
      <IconWarning aria-hidden className="mt-0.5 size-[15px] shrink-0" />
      <p className="min-w-0 flex-1 leading-relaxed wrap-break-word select-text">
        {error.userMessage}
      </p>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={t('articles.dismissError')}
        title={t('articles.dismissError')}
        className="-my-1 -mr-1 shrink-0 text-destructive hover:bg-destructive/15 hover:text-destructive"
        onClick={onDismiss}
      >
        <IconClose aria-hidden className="size-[15px]" />
      </Button>
    </div>
  );
}

export function ListSkeleton(): ReactElement {
  const { t } = useI18n();

  return (
    <div
      aria-busy="true"
      aria-label={t('articles.loadingList')}
      className="flex min-h-0 flex-1 flex-col justify-center gap-4 p-4"
    >
      {[0, 1, 2, 3, 4].map((row) => (
        <div key={row} className="flex flex-col gap-2">
          <Skeleton className="h-2.5 w-24 bg-border/70" />
          <Skeleton className="h-3.5 w-full bg-border/70" />
          <Skeleton className="h-3 w-4/5 bg-border/70" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  hasFeeds,
  onAddFeed,
}: {
  hasFeeds: boolean;
  onAddFeed: () => void;
}): ReactElement {
  const { t } = useI18n();

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
      <span className="grid size-10 place-items-center rounded-full border border-border bg-muted text-muted-foreground">
        <IconInbox aria-hidden className="size-[18px]" />
      </span>
      <p className="text-sm font-medium">
        {hasFeeds ? t('articles.empty.hasFeeds.title') : t('articles.empty.noFeeds.title')}
      </p>
      <p className="max-w-[26ch] text-xs leading-relaxed text-balance text-muted-foreground">
        {hasFeeds ? t('articles.empty.hasFeeds.body') : t('articles.empty.noFeeds.body')}
      </p>
      {hasFeeds ? null : (
        <Button type="button" size="sm" className="gap-1.5" onClick={onAddFeed}>
          <IconAdd aria-hidden className="size-[16px]" />
          {t('sidebar.addFeed')}
        </Button>
      )}
    </div>
  );
}
