// keydown does not cross into the iframe document, so forward the reader
// shortcuts from the frame. Modified keys are left to the browser/OS.
const FORWARDED_KEYS = new Set(['j', 'k', '?', 'Escape']);

function forwardKey(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing) return;
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (!FORWARDED_KEYS.has(event.key)) return;
  event.preventDefault();
  window.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: event.key,
      code: event.code,
      bubbles: true,
      cancelable: true,
    }),
  );
}

export function attachShortcutForwarding(frame: HTMLIFrameElement): () => void {
  let bound: Document | null = null;

  const bind = (): void => {
    const doc = frame.contentDocument;
    if (!doc || doc === bound) return;
    bound?.removeEventListener('keydown', forwardKey);
    doc.addEventListener('keydown', forwardKey);
    bound = doc;
  };

  frame.addEventListener('load', bind);
  bind();

  return () => {
    frame.removeEventListener('load', bind);
    bound?.removeEventListener('keydown', forwardKey);
    bound = null;
  };
}
