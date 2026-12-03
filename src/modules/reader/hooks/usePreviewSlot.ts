import { useEffect, useRef } from 'react';

import { toAppError } from '@/shared/api/ipc';

import {
  closePreview,
  measureElement,
  openPreview,
  setPreviewBounds,
  setPreviewVisible,
} from '../lib/preview';

interface PreviewSlotOptions {
  on: boolean;
  url: string | null;
  covered: boolean;
  slot: HTMLDivElement | null;
  onError: (message: string) => void;
  setOn: (on: boolean) => void;
}

// The native webview preview is sized against a placeholder in the layout: it
// has to follow the pane as it resizes and hide when another column covers it,
// and it has to be closed when the reader moves to another article.
export function usePreviewSlot({
  on,
  url,
  covered,
  slot,
  onError,
  setOn,
}: PreviewSlotOptions): void {
  const coveredRef = useRef(covered);

  useEffect(() => {
    coveredRef.current = covered;
    if (!on) return;
    void setPreviewVisible(!covered).catch(() => undefined);
  }, [covered, on]);

  useEffect(() => {
    if (!on || !url || !slot) return () => {};
    let opened = false;
    let disposed = false;

    const push = async (bounds: ReturnType<typeof measureElement>): Promise<void> => {
      if (disposed) return;
      if (!opened) {
        await openPreview(url, bounds);
        opened = true;
        await setPreviewVisible(!coveredRef.current);
        return;
      }
      await setPreviewBounds(bounds);
    };

    const sync = (): void => {
      void push(measureElement(slot)).catch((cause: unknown) => {
        onError(toAppError(cause).userMessage);
        setOn(false);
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
  }, [on, url, slot, onError, setOn]);
}
