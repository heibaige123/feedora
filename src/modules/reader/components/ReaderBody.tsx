import { useEffect, useState } from 'react';
import type { ReactElement, RefObject } from 'react';

import { ReaderOutline } from './ReaderOutline';
import { ReaderProgressBar } from './ReaderProgressBar';
import { ReaderSkeletonBody } from './ReaderSkeleton';
import { useReaderOutline } from '../hooks/useReaderOutline';
import { useReadingPosition } from '../hooks/useReadingPosition';
import { useI18n } from '@/shared/i18n';

interface ReaderBodyProps {
  frameRef: RefObject<HTMLIFrameElement | null>;
  src: string;
  ready: boolean;
  title: string;
  articleId: string | null;
  /** Where the reader stopped last time, 0..1, straight from `article_get`. */
  initialRatio: number;
  onSavePosition: (articleId: string, ratio: number) => void;
  onLoad: () => void;
}

const SKELETON_DELAY_MS = 120;

// A blob document is committed within a frame or two, so its body has children
// long before its `load` event: that event waits for every image in the article.
export function ReaderBody({
  frameRef,
  src,
  ready,
  title,
  articleId,
  initialRatio,
  onSavePosition,
  onLoad,
}: ReaderBodyProps): ReactElement {
  const { t } = useI18n();
  const [loadId, setLoadId] = useState(0);
  const [paintedSrc, setPaintedSrc] = useState<string | null>(null);
  const painted = paintedSrc === src;
  useReadingPosition({
    frameRef,
    articleId,
    initialRatio,
    painted,
    loadId,
    onSave: onSavePosition,
  });
  const { sections, activeIndex, progress, scrollToSection, scrollBy, scrollToTop } =
    useReaderOutline(frameRef, painted, loadId);
  const [showSkeleton, setShowSkeleton] = useState(false);

  const documentPainted = (target?: string): boolean => {
    const doc = frameRef.current?.contentDocument;
    if (!doc || doc.URL === 'about:blank') return false;
    if (target !== undefined && doc.URL !== target) return false;
    // A document whose URL is already the blob's can still be between its head
    // and its body: there is no `<body>` for a frame or two.
    const body = doc.querySelector('body');
    return body !== null && body.childElementCount > 0;
  };

  // The rail belongs to the document, not to its images. Gating it on `ready`
  // meant waiting for the iframe's `load`, which fires only after the slowest
  // image: the ring, the rows and the to-top glyph were missing while the reader
  // was already reading. Paint is the signal; `load` still drives the rebind.
  //
  // The src it painted, not a boolean: a switch commits a render before the effect
  // below runs, and "painted" has to mean *this* document already, or the reading
  // position would measure the outgoing one and decide the reader had scrolled.
  useEffect(() => {
    let frame = 0;
    const tick = (): void => {
      if (documentPainted(src)) {
        setPaintedSrc(src);
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [src]);

  // The skeleton exists to cover the one or two blank frames of a late document,
  // so it is armed only while that document is still empty: a paint on a timer
  // alone would drop placeholder lines over a body the reader is already reading.
  useEffect(() => {
    if (ready) {
      setShowSkeleton(false);
      return () => {};
    }
    const timer = window.setTimeout(() => {
      if (!documentPainted()) setShowSkeleton(true);
    }, SKELETON_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [ready, src]);

  // And it leaves on the paint, not on `load`: keeping it until the images finish
  // covered a painted body for as long as the slowest image took.
  useEffect(() => {
    if (!showSkeleton) return () => {};
    let frame = 0;
    let streak = 0;
    const tick = (): void => {
      streak = documentPainted() ? streak + 1 : 0;
      if (streak >= 2) {
        setShowSkeleton(false);
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [showSkeleton]);

  // Every load bumps loadId so the outline rebinds to the new window, and waits two
  // frames: the document is parsed at `load` but not necessarily painted yet.
  const handleLoad = (): void => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        setLoadId((current) => current + 1);
        onLoad();
      }),
    );
  };

  return (
    <div className="relative min-h-0 flex-1">
      <ReaderProgressBar value={progress} />
      <iframe
        ref={frameRef}
        title={t('reader.iframeTitle', { title })}
        src={src}
        // `allow-scripts` is what lets listeners attached from the parent (zoom, copy,
        // keys, progress) run at all: a sandbox without it disables scripting in the
        // frame and silently drops every one of them (measured in WKWebView). Article
        // scripts stay dead through the document's `script-src 'none'` CSP.
        /* oxlint-disable-next-line react/iframe-missing-sandbox */
        sandbox="allow-same-origin allow-scripts allow-popups allow-popups-to-escape-sandbox"
        onLoad={handleLoad}
        className="size-full border-0 bg-background"
      />
      {painted ? (
        <ReaderOutline
          sections={sections}
          activeIndex={activeIndex}
          progress={progress}
          onSelect={scrollToSection}
          onWheelDelta={scrollBy}
          onToTop={scrollToTop}
        />
      ) : showSkeleton ? (
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <ReaderSkeletonBody />
        </div>
      ) : null}
    </div>
  );
}
