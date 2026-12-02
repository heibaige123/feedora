import IconClose from '~icons/mingcute/close-line';
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactElement,
} from 'react';
import { createPortal } from 'react-dom';

import {
  clampPan,
  MIN_ZOOM,
  nextZoom,
  ORIGIN,
  toggleZoom,
  zoomAround,
  type Point,
  type Size,
} from '@/modules/reader/lib/imageZoom';
import { useI18n } from '@/shared/i18n';
import { cn } from '@/shared/lib/utils';

interface ImageLightboxProps {
  src: string;
  alt: string;
  onClose: () => void;
}

const DRAG_THRESHOLD = 3;

function boxOf(node: HTMLElement | null): Size {
  return node ? { width: node.offsetWidth, height: node.offsetHeight } : { width: 0, height: 0 };
}

function centerOf(node: HTMLElement | null): Point {
  if (!node) return ORIGIN;
  const rect = node.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

function transformOf(zoom: number, pan: Point): string {
  return `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`;
}

export function ImageLightbox({ src, alt, onClose }: ImageLightboxProps): ReactElement {
  const { t } = useI18n();
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const previousFocus = useRef<Element | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  // Wheel / drag handlers are native and stable, so the live view lives in a
  // ref and state only mirrors it for rendering.
  const view = useRef<{ zoom: number; pan: Point }>({ zoom: MIN_ZOOM, pan: ORIGIN });
  const drag = useRef<{ start: Point; pan: Point; pointerId: number; moved: boolean } | null>(null);
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [pan, setPan] = useState<Point>(ORIGIN);
  const [dragging, setDragging] = useState(false);

  const apply = useCallback((next: number, nextPan: Point): void => {
    view.current = { zoom: next, pan: nextPan };
    setZoom(next);
    setPan(nextPan);
  }, []);

  // The bounding rect is already translated by the current pan, so the
  // untransformed centre is rect centre minus pan.
  const anchorAt = useCallback((clientX: number, clientY: number): Point => {
    const center = centerOf(imageRef.current);
    const { pan: current } = view.current;
    return { x: clientX - center.x + current.x, y: clientY - center.y + current.y };
  }, []);

  const zoomTo = useCallback(
    (next: number, anchor: Point): void => {
      const { zoom: current, pan: currentPan } = view.current;
      apply(
        next,
        clampPan(zoomAround(currentPan, anchor, current, next), next, boxOf(imageRef.current)),
      );
    },
    [apply],
  );

  useEffect(() => {
    previousFocus.current = document.activeElement;
    closeRef.current?.focus();
    return () => {
      if (previousFocus.current instanceof HTMLElement) previousFocus.current.focus();
    };
  }, []);

  useEffect(() => {
    const node = rootRef.current;
    if (!node) return () => {};
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault();
      const next = nextZoom(view.current.zoom, event.deltaY);
      if (next !== view.current.zoom) zoomTo(next, anchorAt(event.clientX, event.clientY));
    };
    // React's root wheel listener is passive, so preventDefault needs a native
    // listener or the page behind the overlay scrolls.
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [anchorAt, zoomTo]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        onClose();
        return;
      }
      const current = view.current.zoom;
      if (event.key === '+' || event.key === '=') zoomTo(nextZoom(current, -120), ORIGIN);
      else if (event.key === '-') zoomTo(nextZoom(current, 120), ORIGIN);
      else if (event.key === '0') apply(MIN_ZOOM, ORIGIN);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [apply, onClose, zoomTo]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return;
    // Every press starts a fresh gesture: a cancelled drag must not keep its
    // moved flag and swallow the next backdrop click.
    drag.current = null;
    const onCanvas = event.target === rootRef.current || event.target === imageRef.current;
    if (view.current.zoom === MIN_ZOOM || !onCanvas) return;
    drag.current = {
      start: { x: event.clientX, y: event.clientY },
      pan: view.current.pan,
      pointerId: event.pointerId,
      moved: false,
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const dx = event.clientX - state.start.x;
    const dy = event.clientY - state.start.y;
    if (!state.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      state.moved = true;
      // Capture only once the drag is real: capturing on pointerdown retargets
      // the follow-up click to the backdrop, which would close the overlay.
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragging(true);
    }
    const current = view.current.zoom;
    const nextPan = clampPan(
      { x: state.pan.x + dx, y: state.pan.y + dy },
      current,
      boxOf(imageRef.current),
    );
    // Written straight to the node: a pan is one state update per pointer event
    // otherwise, and pointer events arrive faster than a render can finish.
    view.current = { zoom: current, pan: nextPan };
    if (imageRef.current) imageRef.current.style.transform = transformOf(current, nextPan);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    // One commit for the whole gesture: the transform already sits on the node.
    setZoom(view.current.zoom);
    setPan(view.current.pan);
    setDragging(false);
  };

  const onClick = (event: ReactMouseEvent<HTMLDivElement>): void => {
    const moved = drag.current?.moved ?? false;
    drag.current = null;
    if (!moved && event.target === rootRef.current) onClose();
  };

  const onDoubleClick = (event: ReactMouseEvent<HTMLDivElement>): void => {
    if (event.target !== imageRef.current) return;
    zoomTo(toggleZoom(view.current.zoom), anchorAt(event.clientX, event.clientY));
  };

  const reset = useCallback(() => apply(MIN_ZOOM, ORIGIN), [apply]);

  return createPortal(
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('reader.imagePreview')}
      className={cn(
        'fixed inset-0 z-50 flex touch-none items-center justify-center overflow-hidden bg-black/80 p-4 backdrop-blur-sm',
        zoom > MIN_ZOOM ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in',
      )}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onDoubleClick}
    >
      <img
        ref={imageRef}
        src={src}
        alt={alt}
        draggable={false}
        className={cn(
          'max-h-full max-w-full rounded-sm object-contain will-change-transform select-none',
          !dragging &&
            'motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out',
        )}
        style={{ transform: transformOf(zoom, pan) }}
      />
      {zoom > MIN_ZOOM ? (
        <button
          type="button"
          aria-label={t('reader.imageZoomReset')}
          title={t('reader.imageZoomReset')}
          className="absolute top-4 right-16 rounded-full bg-black/55 px-2.5 py-1 text-xs font-medium text-white tabular-nums transition-colors hover:bg-black/75 focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:outline-none"
          onClick={(event) => {
            event.stopPropagation();
            reset();
          }}
        >
          {Math.round(zoom * 100)}%
        </button>
      ) : null}
      <button
        ref={closeRef}
        type="button"
        aria-label={t('common.close')}
        title={t('common.close')}
        className="absolute top-4 right-4 grid size-9 place-items-center rounded-full bg-black/55 text-white transition-colors hover:bg-black/75 focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:outline-none"
        onClick={onClose}
      >
        <IconClose aria-hidden className="size-[16px]" />
      </button>
    </div>,
    document.body,
  );
}
