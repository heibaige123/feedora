import { isElement } from '@/shared/lib/crossRealm';

export interface ReaderImage {
  src: string;
  alt: string;
}

// The sandboxed iframe runs no scripts, so the host listens on its document.
export function attachImageZoom(
  frame: HTMLIFrameElement,
  onZoom: (image: ReaderImage) => void,
): () => void {
  let bound: Document | null = null;

  const onClick = (event: Event): void => {
    if (!isElement(event.target)) return;
    const image = event.target.closest('img');
    if (!image || !image.closest('.body')) return;
    const src = image.currentSrc || image.src;
    if (!src) return;
    event.preventDefault();
    event.stopPropagation();
    onZoom({ src, alt: image.getAttribute('alt') ?? '' });
  };

  const bind = (): void => {
    const doc = frame.contentDocument;
    if (!doc || doc === bound) return;
    bound?.removeEventListener('click', onClick, true);
    doc.addEventListener('click', onClick, true);
    bound = doc;
  };

  frame.addEventListener('load', bind);
  bind();

  return () => {
    frame.removeEventListener('load', bind);
    bound?.removeEventListener('click', onClick, true);
    bound = null;
  };
}
