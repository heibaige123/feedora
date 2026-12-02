import IconClose from '~icons/mingcute/close-line';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent as ReactMouseEvent, ReactElement } from 'react';
import { createPortal } from 'react-dom';
import {
  TransformComponent,
  TransformWrapper,
  type ReactZoomPanPinchContentRef,
  type ReactZoomPanPinchRef,
} from 'react-zoom-pan-pinch';

import { useI18n } from '@/shared/i18n';
import { cn } from '@/shared/lib/utils';

interface ImageLightboxProps {
  src: string;
  alt: string;
  onClose: () => void;
}

// Zoom counts the fitting box as 1, so the chip percentage and the gesture
// range mean the same thing at every picture size.
const MIN_ZOOM = 1;
const MAX_ZOOM = 5;
// Additive per wheel pixel; the library multiplies it by the delta itself.
const WHEEL_STEP = 0.0015;
const KEY_STEP = 0.5;
const DOUBLE_CLICK_STEP = 1.5;
const PADDING = '1rem';

const FILL: CSSProperties = { width: '100%', height: '100%' };

// Sized by the browser from the picture's own ratio, so the content box is the
// picture and the pan bounds stop at its edges instead of at the letterbox
// around it. Viewport units match the padded overlay because it is fixed.
const PICTURE: CSSProperties = {
  maxWidth: `calc(100vw - 2 * ${PADDING})`,
  maxHeight: `calc(100vh - 2 * ${PADDING})`,
};

function percentOf(scale: number): number {
  return Math.round(scale * 100);
}

// The zoom animations are the only motion here, so they are the only thing a
// reduced-motion preference has to turn off.
function easingTime(): number {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 150;
}

export function ImageLightbox({ src, alt, onClose }: ImageLightboxProps): ReactElement {
  const { t } = useI18n();
  const controls = useRef<ReactZoomPanPinchContentRef | null>(null);
  const previousFocus = useRef<Element | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const [scale, setScale] = useState(MIN_ZOOM);
  const [dragging, setDragging] = useState(false);
  const percent = percentOf(scale);
  const shownPercent = useRef(percent);
  const zoomed = percent > 100;

  useEffect(() => {
    previousFocus.current = document.activeElement;
    closeRef.current?.focus();
    return () => {
      if (previousFocus.current instanceof HTMLElement) previousFocus.current.focus();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        onClose();
        return;
      }
      if (event.key === '0') {
        event.preventDefault();
        void controls.current?.resetTransform(easingTime());
        return;
      }
      if (event.key !== '+' && event.key !== '=' && event.key !== '-') return;
      event.preventDefault();
      void controls.current?.zoomIn(event.key === '-' ? -KEY_STEP : KEY_STEP, easingTime());
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  // A pan reports the same scale on every frame, so the percentage is what
  // decides whether this re-renders at all.
  const onTransform = useCallback((_ref: ReactZoomPanPinchRef, state: { scale: number }): void => {
    if (percentOf(state.scale) === shownPercent.current) return;
    shownPercent.current = percentOf(state.scale);
    setScale(state.scale);
  }, []);

  const reset = useCallback((): void => {
    void controls.current?.resetTransform(easingTime());
  }, []);

  const onClick = (event: ReactMouseEvent<HTMLDivElement>): void => {
    const target = event.target;
    // Anything outside the picture is backdrop; a pan that ends there is
    // swallowed by the library's post-pan click suppression.
    if (target instanceof Element && target.closest('.lightbox-canvas')) return;
    onClose();
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('reader.imagePreview')}
      className={cn(
        'fixed inset-0 z-50 flex touch-none items-center justify-center overflow-hidden bg-black/80 backdrop-blur-sm',
        zoomed ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in',
      )}
      style={{ padding: PADDING }}
      onClick={onClick}
    >
      <TransformWrapper
        ref={controls}
        minScale={MIN_ZOOM}
        maxScale={MAX_ZOOM}
        limitToBounds
        centerOnInit
        centerZoomedOut
        wheel={{ step: WHEEL_STEP }}
        doubleClick={{ mode: 'toggle', step: DOUBLE_CLICK_STEP, animationTime: easingTime() }}
        panning={{ allowMiddleClickPan: false, allowRightClickPan: false }}
        onTransform={onTransform}
        onPanningStart={() => setDragging(true)}
        onPanningStop={() => setDragging(false)}
      >
        <TransformComponent wrapperStyle={FILL} contentClass="lightbox-canvas">
          <img src={src} alt={alt} draggable={false} style={PICTURE} className="select-none" />
        </TransformComponent>
      </TransformWrapper>
      {zoomed ? (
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
          {percent}%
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
