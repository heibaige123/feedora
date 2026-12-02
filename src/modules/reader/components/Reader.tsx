import IconPreview from '~icons/mingcute/app-window-line';
import IconArrowLeft from '~icons/mingcute/arrow-left-line';
import IconExternal from '~icons/mingcute/external-link-line';
import IconCircleFill from '~icons/mingcute/round-fill';
import IconCircle from '~icons/mingcute/round-line';
import IconStarFill from '~icons/mingcute/star-fill';
import IconStarLine from '~icons/mingcute/star-line';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';

import { Button } from '@/shared/ui/button';
import {
  buildDocument,
  useBlobUrl,
  useReaderTheme,
  type ReaderOptions,
} from '@/modules/reader/lib/readerDocument';
import { ImageLightbox } from './ImageLightbox';
import { MissingBody } from './ReaderMissingBody';
import { ReaderEmpty } from './ReaderEmpty';
import { ReaderSkeleton, ReaderSkeletonBody } from './ReaderSkeleton';
import { ReaderMeta } from './ReaderMeta';
import { attachCodeCopy } from '@/modules/reader/lib/readerCopy';
import { attachLinkTip } from '@/modules/reader/lib/readerLinkTip';
import { attachImageZoom, type ReaderImage } from '@/modules/reader/lib/readerImages';
import { attachShortcutForwarding } from '@/modules/reader/lib/readerKeys';
import { readingMinutes } from '@/shared/lib/format';
import { toAppError } from '@/shared/api/ipc';
import { openExternal } from '@/shared/lib/open';
import {
  closePreview,
  measureElement,
  openPreview,
  setPreviewBounds,
  setPreviewVisible,
} from '@/modules/reader/lib/preview';
import type { ArticleDetail } from '@/shared/api/bindings';
import { useI18n } from '@/shared/i18n';
import { cn } from '@/shared/lib/utils';
import type { OpenMode } from '@/shared/stores/preferences';

export interface ReaderProps {
  detail: ArticleDetail | null;
  options: ReaderOptions;
  openMode: OpenMode;
  loading: boolean;
  detailLoading: boolean;
  covered: boolean;
  hasFeeds: boolean;
  listEmpty: boolean;
  onClose: () => void;
  onToggleStar: () => void;
  onToggleRead: () => void;
}

export function Reader({
  detail,
  options,
  openMode,
  loading,
  detailLoading,
  covered,
  hasFeeds,
  listEmpty,
  onClose,
  onToggleStar,
  onToggleRead,
}: ReaderProps): ReactElement {
  const { t, locale } = useI18n();
  const theme = useReaderTheme();
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [readySrc, setReadySrc] = useState<string | null>(null);
  const [previewOn, setPreviewOn] = useState(false);
  const [zoomedImage, setZoomedImage] = useState<ReaderImage | null>(null);
  const closeZoom = useCallback(() => setZoomedImage(null), []);
  const openZoom = useCallback((image: ReaderImage) => setZoomedImage(image), []);
  const doc = useMemo(
    () => (detail ? buildDocument(detail, theme, options, locale) : null),
    [detail, theme, options, locale],
  );
  const src = useBlobUrl(doc);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const slotRef = useRef<HTMLDivElement | null>(null);
  const previewUrl = detail?.url ?? null;
  const minutes = readingMinutes(detail?.wordCount ?? null);

  const coveredRef = useRef(covered);
  useEffect(() => {
    coveredRef.current = covered;
    if (!previewOn) return;
    void setPreviewVisible(!covered).catch(() => undefined);
  }, [covered, previewOn]);

  useEffect(() => {
    if (!previewOn || !previewUrl) return () => {};

    const slot = slotRef.current;
    if (!slot) return () => {};

    let opened = false;
    let disposed = false;

    const push = async (bounds: ReturnType<typeof measureElement>): Promise<void> => {
      if (disposed) return;
      if (!opened) {
        await openPreview(previewUrl, bounds);
        opened = true;
        await setPreviewVisible(!coveredRef.current);
        return;
      }
      await setPreviewBounds(bounds);
    };

    const sync = (): void => {
      void push(measureElement(slot)).catch((cause: unknown) => {
        setPreviewError(toAppError(cause).userMessage);
        setPreviewOn(false);
      });
    };

    sync();
    const frame = window.requestAnimationFrame(sync);
    const settle = window.setTimeout(sync, 200);

    const observer = new ResizeObserver(() => {
      if (opened && !disposed) sync();
    });
    observer.observe(slot);
    window.addEventListener('resize', sync);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      window.clearTimeout(settle);
      observer.disconnect();
      window.removeEventListener('resize', sync);
      void closePreview().catch(() => undefined);
    };
  }, [previewOn, previewUrl]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return () => {};
    const detachCopy = attachCodeCopy(frame);
    const detachTip = attachLinkTip(frame);
    const detachKeys = attachShortcutForwarding(frame);
    const detachImages = attachImageZoom(frame, openZoom);
    return () => {
      detachCopy();
      detachTip();
      detachKeys();
      detachImages();
    };
  }, [src, openZoom]);

  useEffect(() => {
    setPreviewError(null);
    setZoomedImage(null);
    setPreviewOn(openMode === 'browser' && Boolean(detail?.url));
  }, [detail?.id, detail?.url, openMode]);

  return (
    <>
      <section
        aria-label={t('reader.sectionLabel')}
        className="flex min-h-0 min-w-0 flex-1 flex-col bg-background"
      >
        {detail ? (
          <>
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
                <ReaderMeta detail={detail} minutes={minutes} error={previewError} />
              </div>
              <Button
                type="button"
                variant={detail.isStarred ? 'secondary' : 'ghost'}
                size="icon-sm"
                aria-label={detail.isStarred ? t('reader.unstar') : t('reader.star')}
                aria-pressed={detail.isStarred}
                title={detail.isStarred ? t('reader.unstar') : t('reader.star')}
                onClick={onToggleStar}
              >
                {detail.isStarred ? (
                  <IconStarFill aria-hidden className="size-[16px] text-primary" />
                ) : (
                  <IconStarLine aria-hidden className="size-[16px]" />
                )}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={detail.isRead ? t('articles.markUnread') : t('articles.markRead')}
                title={detail.isRead ? t('articles.markUnread') : t('articles.markRead')}
                onClick={onToggleRead}
              >
                {detail.isRead ? (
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
                className={cn(!detail.url && 'invisible')}
                onClick={() => {
                  setPreviewError(null);
                  setPreviewOn((current) => !current);
                }}
              >
                <IconPreview aria-hidden className="size-[16px]" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t('reader.openExternal')}
                title={t('reader.openExternal')}
                className={cn(!detail.url && 'invisible')}
                onClick={() => {
                  if (detail.url) void openExternal(detail.url);
                }}
              >
                <IconExternal aria-hidden className="size-[16px]" />
              </Button>
            </header>

            {previewOn && detail.url ? (
              <div className="relative min-h-0 flex-1">
                <div ref={slotRef} className="absolute inset-0" />
                <p className="pointer-events-none absolute inset-0 grid place-items-center text-xs text-muted-foreground">
                  {t('reader.loadingPreview')}
                </p>
              </div>
            ) : src ? (
              <div className="relative min-h-0 flex-1">
                <iframe
                  ref={frameRef}
                  title={t('reader.iframeTitle', { title: detail.title })}
                  src={src}
                  sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
                  onLoad={() => setReadySrc(src)}
                  className="h-full w-full border-0"
                />
                {readySrc === src ? null : (
                  <div aria-hidden className="pointer-events-none absolute inset-0">
                    <ReaderSkeletonBody />
                  </div>
                )}
              </div>
            ) : detailLoading ? (
              <ReaderSkeletonBody />
            ) : (
              <MissingBody detail={detail} onPreview={() => setPreviewOn(true)} />
            )}
          </>
        ) : detailLoading ? (
          <ReaderSkeleton />
        ) : (
          <ReaderEmpty hasFeeds={hasFeeds} listEmpty={listEmpty} loading={loading} />
        )}
      </section>
      {zoomedImage ? (
        <ImageLightbox src={zoomedImage.src} alt={zoomedImage.alt} onClose={closeZoom} />
      ) : null}
    </>
  );
}
