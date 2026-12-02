import IconPreview from '~icons/tabler/browser';
import IconArrowLeft from '~icons/mingcute/arrow-left-line';
import IconExternal from '~icons/tabler/external-link';
import IconCircleFill from '~icons/mingcute/round-fill';
import IconCircle from '~icons/mingcute/round-line';
import IconStarFill from '~icons/mingcute/star-fill';
import IconStarLine from '~icons/mingcute/star-line';
import type { ReactElement } from 'react';

import { Button } from '@/shared/ui/button';
import { useI18n } from '@/shared/i18n';
import { cn } from '@/shared/lib/utils';
import type { ArticleDetail, ArticleRow } from '@/shared/api/bindings';
import { ReaderMeta } from './ReaderMeta';

export interface ReaderHeaderProps {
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
}: ReaderHeaderProps): ReactElement {
  const { t } = useI18n();
  const hasArticle = detail !== null;
  const canOpen = Boolean(detail?.url);

  return (
    <header
      data-tauri-drag-region="deep"
      className="titlebar-inset titlebar-inset-when-overlay touch-bar flex h-11 shrink-0 items-center gap-1 border-b border-border pr-3"
    >
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={t('reader.back')}
        title={t('reader.back')}
        className="min-[1080px]:hidden"
        onClick={onClose}
      >
        <IconArrowLeft aria-hidden className="size-[16px]" />
      </Button>
      <div className="min-w-0 flex-1 px-1">
        <ReaderMeta meta={detail ?? row} minutes={minutes} error={previewError} />
      </div>
      <Button
        type="button"
        variant={detail?.isStarred ? 'secondary' : 'ghost'}
        size="icon-sm"
        aria-label={detail?.isStarred ? t('reader.unstar') : t('reader.star')}
        aria-pressed={detail?.isStarred ?? false}
        title={detail?.isStarred ? t('reader.unstar') : t('reader.star')}
        disabled={!hasArticle}
        onClick={onToggleStar}
      >
        {detail?.isStarred ? (
          <IconStarFill aria-hidden className="size-[16px] text-primary" />
        ) : (
          <IconStarLine aria-hidden className="size-[16px]" />
        )}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={detail?.isRead ? t('articles.markUnread') : t('articles.markRead')}
        title={detail?.isRead ? t('articles.markUnread') : t('articles.markRead')}
        disabled={!hasArticle}
        onClick={onToggleRead}
      >
        {detail?.isRead ? (
          <IconCircle aria-hidden className="size-[16px]" />
        ) : (
          <IconCircleFill aria-hidden className="size-[16px]" />
        )}
      </Button>
      <Button
        type="button"
        variant={previewOn ? 'secondary' : 'ghost'}
        size="icon-sm"
        aria-label={previewOn ? t('reader.previewClose') : t('reader.preview')}
        aria-pressed={previewOn}
        title={previewOn ? t('reader.previewClose') : t('reader.preview')}
        disabled={!canOpen}
        className={cn(!canOpen && 'invisible')}
        onClick={onTogglePreview}
      >
        <IconPreview aria-hidden className="size-[16px]" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={t('reader.openExternal')}
        title={t('reader.openExternal')}
        disabled={!canOpen}
        className={cn(!canOpen && 'invisible')}
        onClick={onOpenExternal}
      >
        <IconExternal aria-hidden className="size-[16px]" />
      </Button>
    </header>
  );
}
