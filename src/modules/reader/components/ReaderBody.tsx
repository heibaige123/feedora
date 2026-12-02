import { useEffect, useState } from 'react';
import type { ReactElement, RefObject } from 'react';

import { ReaderOutline } from './ReaderOutline';
import { ReaderProgressBar } from './ReaderProgressBar';
import { ReaderSkeletonBody } from './ReaderSkeleton';
import { useReaderOutline } from '../hooks/useReaderOutline';
import { useI18n } from '@/shared/i18n';

interface ReaderBodyProps {
  frameRef: RefObject<HTMLIFrameElement | null>;
  src: string;
  ready: boolean;
  title: string;
  onLoad: () => void;
}

const SKELETON_DELAY_MS = 120;

// A blob document is committed within a frame or two, so its body has children
// long before its `load` event: that event waits for every image in the article.
export function ReaderBody({ frameRef, src, ready, title, onLoad }: ReaderBodyProps): ReactElement {
  const { t } = useI18n();
  const [loadId, setLoadId] = useState(0);
  const { sections, activeIndex, progress, scrollToSection, scrollBy, scrollToTop } =
    useReaderOutline(frameRef, ready, loadId);
  const [showSkeleton, setShowSkeleton] = useState(false);

  const documentPainted = (): boolean => {
    const doc = frameRef.current?.contentDocument;
    if (!doc || doc.URL === 'about:blank') return false;
    return doc.body.childElementCount > 0;
  };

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
    let painted = 0;
    const tick = (): void => {
      painted = documentPainted() ? painted + 1 : 0;
      if (painted >= 2) {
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
      {ready ? (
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
