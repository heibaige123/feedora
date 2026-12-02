import { useEffect, useRef } from 'react';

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
  const latest = useRef(handlers);

  // Written after the commit, not during render: the listeners read a ref, so a
  // concurrent render that never commits can never publish half-built handlers.
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing) return;
      const current = latest.current;

      if (event.key === 'Escape') {
        if (current.blocked || hasOpenPopup()) return;
        current.onEscape?.();
        return;
      }

      if (current.blocked || hasOpenPopup()) return;

      if (event.metaKey || event.ctrlKey) {
        if (event.altKey || event.shiftKey) return;
        const action =
          event.code === 'KeyN'
            ? current.onAdd
            : event.code === 'Comma'
              ? current.onSettings
              : event.code === 'KeyR'
                ? current.onRefresh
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
          ? () => current.onStep?.(1)
          : event.key === 'k'
            ? () => current.onStep?.(-1)
            : event.key === '?'
              ? current.onHelp
              : undefined;
      if (action === undefined) return;
      event.preventDefault();
      action();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
