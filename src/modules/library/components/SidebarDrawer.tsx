import IconClose from '~icons/mingcute/close-line';
import { useEffect, useRef } from 'react';
import type { ReactElement, ReactNode } from 'react';

import { Hint } from '@/shared/components/Hint';
import { Button } from '@/shared/ui/button';
import { useI18n } from '@/shared/i18n';
import { cn } from '@/shared/lib/utils';

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export function SidebarDrawer({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}): ReactElement {
  const { t } = useI18n();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const active = open;

  useEffect(() => {
    if (!active) return () => {};
    const panel = panelRef.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const target =
      panel?.querySelector<HTMLElement>('[aria-current="page"]') ??
      panel?.querySelector<HTMLElement>(FOCUSABLE);
    target?.focus();

    return () => {
      const current = document.activeElement;
      const dialog = current instanceof Element ? current.closest('[role="dialog"]') : null;
      if (dialog && dialog !== panel) return;
      if (previous?.isConnected) previous.focus();
    };
  }, [active]);

  useEffect(() => {
    if (!active) return () => {};

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        if (document.querySelector('[data-slot="dialog-content"]')) return;
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      if (document.querySelector('[data-slot="dialog-content"]')) return;

      const panel = panelRef.current;
      if (!panel) return;
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (element) => element.getClientRects().length > 0,
      );
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;

      const focused = document.activeElement;
      const inside = focused instanceof Node && panel.contains(focused);
      if (event.shiftKey && (!inside || focused === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (!inside || focused === last)) {
        event.preventDefault();
        first.focus();
      }
    };

    // Capture, not bubble: an open Base UI tooltip on the focused trigger eats
    // Escape (it stops propagation so a nested popover stays open), and the
    // drawer would ignore the key that was meant for it.
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [active, onClose]);

  return (
    <>
      {open ? (
        <div
          aria-hidden
          className="fixed inset-0 z-30 bg-foreground/20 md:hidden"
          onClick={onClose}
        />
      ) : null}
      <div
        ref={panelRef}
        role={active ? 'dialog' : undefined}
        aria-modal={active ? true : undefined}
        aria-label={active ? t('articles.sidebar') : undefined}
        inert={!open ? true : undefined}
        className={cn(
          'fixed inset-y-0 left-0 z-40 w-[264px] bg-background transition-transform duration-200',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <Hint label={t('sidebar.closeDrawer')}>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t('sidebar.closeDrawer')}
            onClick={onClose}
            className="absolute top-2 right-2 z-10 after:absolute after:-inset-2"
          >
            <IconClose aria-hidden className="size-[16px]" />
          </Button>
        </Hint>
        {children}
      </div>
    </>
  );
}
