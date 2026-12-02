import type { KeyboardEvent } from 'react';

export function openContextMenuOnKey(event: KeyboardEvent<HTMLElement>): void {
  const isMenuKey = event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey);
  if (!isMenuKey) return;

  event.preventDefault();
  const row = event.currentTarget;
  const rect = row.getBoundingClientRect();
  row.dispatchEvent(
    new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: Math.round(rect.left + 20),
      clientY: Math.round(rect.top + rect.height / 2),
    }),
  );
}
