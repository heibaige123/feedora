import { useEffect, useEffectEvent } from 'react';

export interface ShortcutHandlers {
  onAdd?: () => void;
  onSettings?: () => void;
  onRefresh?: () => void;
  onStep?: (delta: 1 | -1) => void;
  onEscape?: () => void;
  onHelp?: () => void;
  blocked?: boolean;
}

const TEXT_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

function hasOpenPopup(): boolean {
  return (
    document.querySelector(
      '[data-slot="dialog-content"][data-open], [data-slot="select-content"], [role="menu"], [role="listbox"]',
    ) !== null
  );
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return TEXT_TAGS.has(target.tagName);
}

export function useShortcuts(handlers: ShortcutHandlers): void {
  // The DOM listener is registered once, but it must see the handlers of the
  // latest committed render; `useEffectEvent` is exactly that, without the ref.
  const onKeyDown = useEffectEvent((event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.isComposing) return;
    if (event.key === 'Escape') {
      if (handlers.blocked || hasOpenPopup()) return;
      handlers.onEscape?.();
      return;
    }

    if (handlers.blocked || hasOpenPopup()) return;

    if (event.metaKey || event.ctrlKey) {
      if (event.altKey || event.shiftKey) return;
      const action =
        event.code === 'KeyN'
          ? handlers.onAdd
          : event.code === 'Comma'
            ? handlers.onSettings
            : event.code === 'KeyR'
              ? handlers.onRefresh
              : undefined;
      if (action === undefined) return;
      event.preventDefault();
      action();
      return;
    }

    if (event.altKey) return;
    if (isTyping(event.target)) return;

    const action =
      event.key === 'j'
        ? () => handlers.onStep?.(1)
        : event.key === 'k'
          ? () => handlers.onStep?.(-1)
          : event.key === '?'
            ? handlers.onHelp
            : undefined;
    if (action === undefined) return;
    event.preventDefault();
    action();
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent): void => onKeyDown(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
}
