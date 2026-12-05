import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';

import {
  buildDocument,
  useBlobUrl,
  useReaderTheme,
  type ReaderOptions,
} from '@/modules/reader/lib/readerDocument';
import { ImageLightbox } from './ImageLightbox';
import { MissingBody } from './ReaderMissingBody';
import { ReaderBody } from './ReaderBody';
import { TranslatePopover } from './TranslatePopover';
import { usePreviewSlot } from '../hooks/usePreviewSlot';
import { useTranslateChoice } from '../hooks/useTranslateChoice';
import { ReaderEmpty } from './ReaderEmpty';
import { ReaderHeader } from './ReaderHeader';
import { ReaderSkeleton, ReaderSkeletonBar, ReaderSkeletonBody } from './ReaderSkeleton';
import { attachCodeCopy } from '@/modules/reader/lib/readerCopy';
import { containsCode, containsDiagram } from '@/modules/reader/lib/codeBlocks';
import { useDiagramReady } from '@/modules/reader/lib/diagrams';
import { useHighlightReady } from '@/modules/reader/lib/highlight';
import { attachLinkOpen } from '@/modules/reader/lib/readerLinks';
import { attachLinkTip } from '@/modules/reader/lib/readerLinkTip';
import { attachImageZoom, type ReaderImage } from '@/modules/reader/lib/readerImages';
import { attachShortcutForwarding } from '@/modules/reader/lib/readerKeys';
import { readingMinutes } from '@/shared/lib/format';
import { useSlowFlag } from '@/shared/hooks/useSlowFlag';
import { openExternal } from '@/shared/lib/open';
import type { ArticleDetail, ArticleRow } from '@/shared/api/bindings';
import { useI18n } from '@/shared/i18n';
import { positionFor } from '@/shared/stores/reading-position';
import type { OpenMode } from '@/shared/stores/preferences';

const DETAIL_SKELETON_DELAY_MS = 150;

export interface ReaderProps {
  detail: ArticleDetail | null;
  row: ArticleRow | null;
  options: ReaderOptions;
  openMode: OpenMode;
  detailLoading: boolean;
  covered: boolean;
  hasFeeds: boolean;
  listEmpty: boolean;
  onClose: () => void;
  onToggleStar: () => void;
  onToggleRead: () => void;
  onSavePosition: (articleId: string, ratio: number) => void;
}

export function Reader({
  detail,
  row,
  options,
  openMode,
  detailLoading,
  covered,
  hasFeeds,
  listEmpty,
  onClose,
  onToggleStar,
  onToggleRead,
  onSavePosition,
}: ReaderProps): ReactElement {
  const { t, locale } = useI18n();
  const theme = useReaderTheme();
  // `article_get` is SQLite, usually one frame: the wipe that a switch causes must
  // not be filled with placeholder lines before the new body has had a chance.
  const showDetailSkeleton = useSlowFlag(detailLoading, DETAIL_SKELETON_DELAY_MS);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [readySrc, setReadySrc] = useState<string | null>(null);
  const [previewOn, setPreviewOn] = useState(false);
  const [zoomedImage, setZoomedImage] = useState<ReaderImage | null>(null);
  const closeZoom = useCallback(() => setZoomedImage(null), []);
  const openZoom = useCallback((image: ReaderImage) => setZoomedImage(image), []);
  // A feed that only ships a summary has no document to build: it renders as a
  // centered excerpt in the host instead of an iframe with a stub body.
  const summaryOnly = detail !== null && !detail.contentHtml?.trim();
  const highlightReady = useHighlightReady();
  const needsDiagram = containsDiagram(detail?.contentHtml ?? null);
  const diagramReady = useDiagramReady(needsDiagram);
  // A lazy code module only forces the second build when this body actually has
  // what it renders; the highlighter and the diagram renderer are separate deps
  // because either one can land after the first paint.
  const highlightedBody =
    highlightReady && options.highlight && containsCode(detail?.contentHtml ?? null);
  // isRead/isStarred change the detail object but not the document; keeping them
  // out of these deps is what stops "mark as read" from reloading the iframe.
  const doc = useMemo(
    () => (detail && !summaryOnly ? buildDocument(detail, theme, options, locale) : null),
    [
      summaryOnly,
      highlightedBody,
      diagramReady,
      detail?.contentHtml,
      detail?.summary,
      detail?.digest,
      detail?.title,
      detail?.author,
      detail?.siteName,
      detail?.feedTitle,
      detail?.publishedAt,
      detail?.firstSeenAt,
      detail?.url,
      theme.background,
      theme.dark,
      options.codeWrap,
      options.showCodeLanguage,
      options.highlight,
      locale,
    ],
  );
  const src = useBlobUrl(doc);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  // The preview slot is state, not a ref: the effect below has to re-run once the
  // native preview has somewhere to land, including when the user opened it while
  // the detail was still loading.
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const previewUrl = detail?.url ?? row?.url ?? null;
  const articleId = row?.id ?? detail?.id ?? null;
  const minutes = readingMinutes(detail?.wordCount ?? null);
  const translate = useTranslateChoice(detail, locale);
  const translateControl = (
    <TranslatePopover
      open={translate.open}
      onOpenChange={translate.setOpen}
      initial={translate.choice}
      onConfirm={translate.confirm}
      disabled={detail === null}
    />
  );
  const togglePreview = useCallback(() => {
    setPreviewError(null);
    setPreviewOn((current) => !current);
  }, []);
  const openOriginal = useCallback(() => {
    if (previewUrl) void openExternal(previewUrl);
  }, [previewUrl]);

  usePreviewSlot({
    on: previewOn,
    url: previewUrl,
    covered,
    slot,
    onError: setPreviewError,
    setOn: setPreviewOn,
  });

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return () => {};
    const detachCopy = attachCodeCopy(frame);
    const detachLinks = attachLinkOpen(frame);
    const detachTip = attachLinkTip(frame);
    const detachKeys = attachShortcutForwarding(frame);
    const detachImages = attachImageZoom(frame, openZoom);
    return () => {
      detachCopy();
      detachLinks();
      detachTip();
      detachKeys();
      detachImages();
    };
  }, [src, openZoom]);

  // Keyed on the article, not on `detail`: a detail that lands after a preview
  // was opened must not close it again.
  useEffect(() => {
    setPreviewError(null);
    setZoomedImage(null);
    setPreviewOn(openMode === 'browser' && previewUrl !== null);
  }, [articleId, openMode, previewUrl]);

  const previewPane = (
    <div className="relative min-h-0 flex-1">
      <div ref={setSlot} className="absolute inset-0" />
      <p className="pointer-events-none absolute inset-0 grid place-items-center text-xs text-muted-foreground">
        {t('reader.loadingPreview')}
      </p>
    </div>
  );

  return (
    <>
      <section
        aria-label={t('reader.sectionLabel')}
        className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background"
      >
        {detail ? (
          <>
            <ReaderHeader
              detail={detail}
              row={row ?? detail}
              minutes={minutes}
              previewOn={previewOn}
              previewError={previewError}
              onClose={onClose}
              onToggleStar={onToggleStar}
              onToggleRead={onToggleRead}
              onTogglePreview={togglePreview}
              onOpenExternal={openOriginal}
              translate={translateControl}
            />

            {previewOn && previewUrl ? (
              previewPane
            ) : src ? (
              <ReaderBody
                frameRef={frameRef}
                src={src}
                ready={readySrc === src}
                title={detail.title}
                articleId={articleId}
                initialRatio={positionFor(detail.id, detail.scrollRatio)}
                onSavePosition={onSavePosition}
                onLoad={() => setReadySrc(src)}
              />
            ) : (
              // No document at all: the feed shipped only an excerpt. When the core
              // is already fetching the page, the excerpt still paints first and
              // says so, instead of parking skeleton lines in front of real text.
              // A source that can never yield a page (`x.com`-style login walls, a
              // row with no link) is not waiting on anything: its own text is the
              // body, so the notice and the buttons would only describe a failure
              // that did not happen.
              <MissingBody
                detail={detail}
                pending={detail.bodyPending}
                excerptOnly={detail.excerptOnly}
                onPreview={() => setPreviewOn(true)}
              />
            )}
          </>
        ) : detailLoading && row ? (
          <>
            <ReaderHeader
              detail={null}
              row={row}
              minutes={null}
              previewOn={previewOn}
              previewError={previewError}
              onClose={onClose}
              onToggleStar={onToggleStar}
              onToggleRead={onToggleRead}
              onTogglePreview={togglePreview}
              onOpenExternal={openOriginal}
              translate={translateControl}
            />
            {previewOn && previewUrl ? (
              previewPane
            ) : showDetailSkeleton ? (
              <ReaderSkeletonBody />
            ) : (
              <div aria-hidden className="min-h-0 flex-1" />
            )}
          </>
        ) : detailLoading ? (
          showDetailSkeleton ? (
            <ReaderSkeleton />
          ) : (
            <ReaderSkeletonBar />
          )
        ) : (
          <ReaderEmpty hasFeeds={hasFeeds} listEmpty={listEmpty} />
        )}
      </section>
      {zoomedImage ? (
        <ImageLightbox src={zoomedImage.src} alt={zoomedImage.alt} onClose={closeZoom} />
      ) : null}
    </>
  );
}
