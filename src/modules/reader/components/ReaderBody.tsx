import { useEffect, useState } from 'react';
import type { ReactElement, RefObject } from 'react';

import { ReaderOutline } from './ReaderOutline';
import { ReaderProgressBar } from './ReaderProgressBar';
import { ReaderSkeletonBody } from './ReaderSkeleton';
import { useReaderOutline } from '../hooks/useReaderOutline';
import { useI18n } from '@/shared/i18n';

export interface ReaderBodyProps {
  frameRef: RefObject<HTMLIFrameElement | null>;
  src: string;
  ready: boolean;
  title: string;
  onLoad: () => void;
}

export function ReaderBody({ frameRef, src, ready, title, onLoad }: ReaderBodyProps): ReactElement {
  const { t } = useI18n();
  const { sections, activeIndex, progress, scrollToSection, scrollBy } = useReaderOutline(
    frameRef,
    ready,
  );
  // A local blob paints in a frame or two; only reveal the skeleton once the body
  // is actually late, so a normal switch never flashes placeholder lines.
  const [showSkeleton, setShowSkeleton] = useState(false);

  useEffect(() => {
    if (ready) {
      setShowSkeleton(false);
      return () => {};
    }
    const timer = window.setTimeout(() => setShowSkeleton(true), 120);
    return () => window.clearTimeout(timer);
  }, [ready, src]);

  // The skeleton must survive the load event: the iframe document has been parsed
  // but not painted yet, and dropping the overlay there flashes the sheet.
  const handleLoad = (): void => {
    requestAnimationFrame(() => requestAnimationFrame(onLoad));
  };

  return (
    <>
      <ReaderProgressBar value={progress} />
      <div className="relative min-h-0 flex-1">
        <iframe
          ref={frameRef}
          title={t('reader.iframeTitle', { title })}
          src={src}
          sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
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
          />
        ) : showSkeleton ? (
          <div aria-hidden className="pointer-events-none absolute inset-0">
            <ReaderSkeletonBody />
          </div>
        ) : null}
      </div>
    </>
  );
}
