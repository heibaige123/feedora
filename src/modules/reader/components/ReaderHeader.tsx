import IconPreview from '~icons/tabler/browser';
import IconArrowLeft from '~icons/mingcute/arrow-left-line';
import IconExternal from '~icons/tabler/external-link';
import IconCircleFill from '~icons/mingcute/round-fill';
import IconCircle from '~icons/mingcute/round-line';
import IconStarFill from '~icons/mingcute/star-fill';
import IconStarLine from '~icons/mingcute/star-line';
import type { ReactElement, ReactNode } from 'react';

import { Hint } from '@/shared/components/Hint';
import { Button } from '@/shared/ui/button';
import { useI18n } from '@/shared/i18n';
import { cn } from '@/shared/lib/utils';
import type { ArticleDetail, ArticleRow } from '@/shared/api/bindings';
import { ReaderMeta } from './ReaderMeta';

interface ReaderHeaderProps {
  detail: ArticleDetail | null;
  row: ArticleRow;
  minutes: number | null;
  previewOn: boolean;
  previewError: string | null;
  onClose: () => void;
  onToggleStar: () => void;
  onToggleRead: () => void;
  onTogglePreview: () => void;
  onOpenExternal: () => void;
  translate: ReactNode;
}

export function ReaderHeader({
  detail,
  row,
  minutes,
  previewOn,
  previewError,
  onClose,
  onToggleStar,
  onToggleRead,
  onTogglePreview,
  onOpenExternal,
  translate,
}: ReaderHeaderProps): ReactElement {
  const { t } = useI18n();
  // The row already carries the state the toolbar shows, so a detail that is still
  // loading never leaves the buttons greyed out or the last two icons blank.
  const isStarred = detail?.isStarred ?? row.isStarred;
  const isRead = detail?.isRead ?? row.isRead;
  const canOpen = Boolean(detail?.url ?? row.url);

  return (
    <header
      data-tauri-drag-region="deep"
      className="titlebar-inset titlebar-inset-when-overlay touch-bar flex h-11 shrink-0 items-center gap-1 border-b border-border pr-3"
    >
      <Hint label={t('reader.back')}>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('reader.back')}
          className="min-[1080px]:hidden"
          onClick={onClose}
        >
          <IconArrowLeft aria-hidden className="size-[16px]" />
        </Button>
      </Hint>
      <div className="min-w-0 flex-1 px-1">
        <ReaderMeta meta={detail ?? row} minutes={minutes} error={previewError} />
      </div>
      {translate}
      <Hint label={isStarred ? t('reader.unstar') : t('reader.star')}>
        <Button
          type="button"
          variant={isStarred ? 'secondary' : 'ghost'}
          size="icon-sm"
          aria-label={isStarred ? t('reader.unstar') : t('reader.star')}
          aria-pressed={isStarred}
          onClick={onToggleStar}
        >
          {isStarred ? (
            <IconStarFill aria-hidden className="size-[16px] text-primary" />
          ) : (
            <IconStarLine aria-hidden className="size-[16px]" />
          )}
        </Button>
      </Hint>
      <Hint label={isRead ? t('articles.markUnread') : t('articles.markRead')}>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={isRead ? t('articles.markUnread') : t('articles.markRead')}
          onClick={onToggleRead}
        >
          {isRead ? (
            <IconCircle aria-hidden className="size-[16px]" />
          ) : (
            <IconCircleFill aria-hidden className="size-[16px]" />
          )}
        </Button>
      </Hint>
      <Hint label={previewOn ? t('reader.previewClose') : t('reader.preview')}>
        <Button
          type="button"
          variant={previewOn ? 'secondary' : 'ghost'}
          size="icon-sm"
          aria-label={previewOn ? t('reader.previewClose') : t('reader.preview')}
          aria-pressed={previewOn}
          disabled={!canOpen}
          className={cn(!canOpen && 'invisible')}
          onClick={onTogglePreview}
        >
          <IconPreview aria-hidden className="size-[16px]" />
        </Button>
      </Hint>
      <Hint label={t('reader.openExternal')}>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('reader.openExternal')}
          disabled={!canOpen}
          className={cn(!canOpen && 'invisible')}
          onClick={onOpenExternal}
        >
          <IconExternal aria-hidden className="size-[16px]" />
        </Button>
      </Hint>
    </header>
  );
}
