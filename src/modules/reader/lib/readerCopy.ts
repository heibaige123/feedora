import { isElement } from '@/shared/lib/crossRealm';

const COPIED_MS = 1600;

async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return copyByExecCommand(text);
  }
}

function copyByExecCommand(text: string): boolean {
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.top = '-1000px';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
  }
}

function flashCopied(button: Element): void {
  const original = button.getAttribute('data-copy-label') ?? '';
  const copied = button.getAttribute('data-copied-label') ?? '';
  button.setAttribute('data-copied', 'true');
  button.setAttribute('aria-label', copied);
  button.setAttribute('title', copied);
  window.setTimeout(() => {
    button.removeAttribute('data-copied');
    button.setAttribute('aria-label', original);
    button.setAttribute('title', original);
  }, COPIED_MS);
}

function onCodeClick(event: Event): void {
  if (!isElement(event.target)) return;
  const button = event.target.closest('.code-copy');
  if (!button) return;
  const text =
    button.getAttribute('data-code') ??
    button.closest('.code')?.querySelector('pre')?.textContent ??
    '';
  if (!text) return;
  void writeClipboard(text).then((copied) => {
    if (copied) flashCopied(button);
  });
}

// The sandboxed iframe runs no scripts, so the host listens on its document.
// The handler stays in this realm, keeping the clipboard write inside the click.
export function attachCodeCopy(frame: HTMLIFrameElement): () => void {
  let bound: Document | null = null;

  const bind = (): void => {
    const doc = frame.contentDocument;
    if (!doc || doc === bound) return;
    bound?.removeEventListener('click', onCodeClick);
    doc.addEventListener('click', onCodeClick);
    bound = doc;
  };

  frame.addEventListener('load', bind);
  bind();

  return () => {
    frame.removeEventListener('load', bind);
    bound?.removeEventListener('click', onCodeClick);
    bound = null;
  };
}
