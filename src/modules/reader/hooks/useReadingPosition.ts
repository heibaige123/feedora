import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

import { progressRatio, scrollBoxOf, scrollTopFor } from '../lib/outline';

/**
 * Where the reader stopped in the body.
 *
 * Two separate jobs, kept apart on purpose:
 *
 * - **restore** puts the place back once the document has painted, and again whenever
 *   its height changes (late images, a resized window). It only runs while the reader
 *   has not taken over by scrolling this article themselves.
 * - **save** samples the scroll box, because the body document reports no scroll
 *   events inside a sandboxed iframe (see `useReaderOutline`). A save is also the
 *   "opened" stamp: the ratio is written back untouched right after the article
 *   opens, so reopening counts as an open without pretending the reader moved.
 *
 * The ratio — not a pixel offset — is what travels: a re-themed body, another window
 * width or a body that grew from an excerpt to the full post all keep the place.
 */

/** Long enough that a scroll gesture is one write, short enough to survive a kill. */
const SAVE_INTERVAL_MS = 1000;

/** A write only when the place actually moved, as a fraction of the body. */
const SAVE_DELTA = 0.01;

/** Below this a stored ratio is noise, and restoring it would look like a bug. */
const RESTORE_MIN = 0.02;

/** Sub-pixel scroll jitter is not the reader: only a real move claims the place. */
const MOVE_EPS = 2;

export interface ReadingPositionOptions {
  frameRef: RefObject<HTMLIFrameElement | null>;
  articleId: string | null;
  /** Where the article was opened: this session's place, else the stored ratio. */
  initialRatio: number;
  /** The document has paint: the outline works, so the box has real geometry. */
  painted: boolean;
  /** Bumps on the iframe's `load`, which is when late images changed the height. */
  loadId: number;
  onSave: (articleId: string, ratio: number) => void;
}

interface Place {
  id: string | null;
  /** The ratio `onSave` was last called with. */
  saved: number;
  /** The last place read from the box, which is what a flush writes. */
  current: number;
  /** The reader scrolled: restores stop until the next article. */
  moved: boolean;
}

function bodyBox(frameRef: RefObject<HTMLIFrameElement | null>) {
  const doc = frameRef.current?.contentDocument;
  if (!doc || doc.URL === 'about:blank') return null;
  return scrollBoxOf(doc);
}

/**
 * The place in one box, or null when there is no scroll range to speak of.
 *
 * `progressRatio` reports 1 for a body that fits, which is right for a progress bar
 * and wrong for a save: a frame pointed at `about:blank`, or an article shorter than
 * its column, would otherwise write "fully read" over a real place.
 */
function placeIn(box: ReturnType<typeof scrollBoxOf>): number | null {
  const range = box.scrollHeight - box.clientHeight;
  if (!(range > 0)) return null;
  return progressRatio(box.top, box.scrollHeight, box.clientHeight);
}

function restoreInto(frameRef: RefObject<HTMLIFrameElement | null>, ratio: number): void {
  if (!(ratio > RESTORE_MIN)) return;
  const box = bodyBox(frameRef);
  if (!box) return;
  // `auto`, not smooth: this lands before the first frame the reader reads, and an
  // animated jump would be both visible and sampled on the way down.
  box.element.scrollTo({ top: scrollTopFor(ratio, box.scrollHeight, box.clientHeight) });
}

/** Where the document sits after a restore: the top this hook owns. */
function topAfterRestore(frameRef: RefObject<HTMLIFrameElement | null>): number | null {
  return bodyBox(frameRef)?.top ?? null;
}

export function useReadingPosition({
  frameRef,
  articleId,
  initialRatio,
  painted,
  loadId,
  onSave,
}: ReadingPositionOptions): void {
  const save = useRef(onSave);
  save.current = onSave;
  const openedWith = useRef(initialRatio);
  openedWith.current = initialRatio;

  const place = useRef<Place>({ id: null, saved: 0, current: 0, moved: false });
  // The top this hook is responsible for: 0 on a fresh article, the restored top
  // after a restore. Anything else the document shows is the reader.
  const anchor = useRef<number | null>(0);

  // The open itself: this is what stamps the article as opened, with the place it was
  // handed. It reads the ratio only when the article changes — a detail refetched
  // after a star toggle must not rewrite where the reader is.
  useEffect(() => {
    if (articleId === null) return;
    place.current = {
      id: articleId,
      saved: openedWith.current,
      current: openedWith.current,
      moved: false,
    };
    // A new article starts at its own top. The anchor belongs to the document that
    // is on screen, and the previous article's place is not evidence that the reader
    // scrolled this one.
    anchor.current = 0;
    save.current(articleId, openedWith.current);
  }, [articleId]);

  useEffect(() => {
    if (!painted || articleId === null) return;
    if (place.current.id !== articleId || place.current.moved) return;
    const box = bodyBox(frameRef);
    if (!box) return;
    if (anchor.current !== null && Math.abs(box.top - anchor.current) > MOVE_EPS) {
      // The document has moved since this hook last placed it: the reader got there
      // first — a scroll in the second before the load landed — and a restore now
      // would drag them back to a place they have already left.
      place.current.moved = true;
      anchor.current = box.top;
      return;
    }
    restoreInto(frameRef, place.current.saved);
    anchor.current = topAfterRestore(frameRef) ?? anchor.current;
  }, [frameRef, articleId, painted, loadId]);

  useEffect(() => {
    if (!painted || articleId === null) return () => {};
    const win = frameRef.current?.contentWindow;
    let height = -1;
    let viewport = -1;
    let frame = 0;

    const tick = (): void => {
      if (place.current.id !== articleId) return;
      const box = bodyBox(frameRef);
      if (!box) return;
      const resized = box.scrollHeight !== height || box.clientHeight !== viewport;
      const firstMeasure = height < 0;
      height = box.scrollHeight;
      viewport = box.clientHeight;
      if (firstMeasure && anchor.current === null) {
        anchor.current = box.top;
        return;
      }
      // Movement first, and before the resize check: a body that is still growing (a
      // slow image, a font) must not stop the reader from scrolling — a restore in
      // this tick would put them back and the growth would never be recognised.
      if (anchor.current === null || Math.abs(box.top - anchor.current) > MOVE_EPS) {
        // The document is somewhere this hook did not put it: a wheel, a key, a
        // dragged scrollbar. From here the reader owns the place, restores stop.
        place.current.moved = true;
        anchor.current = box.top;
      }
      if (resized) {
        // The body changed size — late images, a wider window. That moves the ratio
        // without the reader, so it is a re-measure, never a save: put the place back
        // instead of recording where the growth left the viewport.
        if (!place.current.moved) {
          restoreInto(frameRef, place.current.saved);
          anchor.current = topAfterRestore(frameRef) ?? anchor.current;
        }
        return;
      }
      if (!place.current.moved) return;
      const next = placeIn(box);
      if (next === null) return;
      place.current.current = next;
      if (Math.abs(next - place.current.saved) < SAVE_DELTA) return;
      place.current.saved = next;
      save.current(articleId, next);
    };

    const timer = window.setInterval(() => {
      if (!window.document.hidden) tick();
    }, SAVE_INTERVAL_MS);

    // A gesture — a wheel flick, a page-down, a tap — must not wait for the interval:
    // the reader can leave the article (j, a click) before the next sample, and the
    // flush needs a value from after the gesture. One frame later is enough: the
    // browser applies the scroll before the next frame paints.
    const sample = (): void => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        tick();
      });
    };
    const keys = new Set(['PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', ' ', 'Home', 'End']);

    window.document.addEventListener('keydown', onKey);
    win?.addEventListener('wheel', sample, { passive: true });
    win?.addEventListener('pointerup', sample, { passive: true });
    win?.addEventListener('touchend', sample, { passive: true });

    function onKey(event: KeyboardEvent): void {
      if (keys.has(event.key)) sample();
    }

    return () => {
      window.clearInterval(timer);
      if (frame) cancelAnimationFrame(frame);
      window.document.removeEventListener('keydown', onKey);
      win?.removeEventListener('wheel', sample);
      win?.removeEventListener('pointerup', sample);
      win?.removeEventListener('touchend', sample);
      // Leaving the article is the last chance to keep the place.
      const box = bodyBox(frameRef);
      const last = (box && placeIn(box)) ?? place.current.current;
      if (Math.abs(last - place.current.saved) >= SAVE_DELTA) save.current(articleId, last);
    };
  }, [frameRef, articleId, painted, loadId]);
}
