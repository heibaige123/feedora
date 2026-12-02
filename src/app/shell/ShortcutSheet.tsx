import type { ReactElement } from 'react';

import { DialogCloseButton } from '@/shared/components/DialogCloseButton';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog';
import { useI18n } from '@/shared/i18n';

const MOD = /mac/i.test(navigator.userAgent) ? '⌘' : 'Ctrl';

const ROWS = [
  [`${MOD} N`, 'shortcuts.add'],
  [`${MOD} ,`, 'shortcuts.settings'],
  [`${MOD} R`, 'shortcuts.refresh'],
  ['J / K', 'shortcuts.step'],
  ['?', 'shortcuts.help'],
  ['Esc', 'shortcuts.close'],
] as const;

export function ShortcutSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}): ReactElement {
  const { t } = useI18n();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[380px]" showCloseButton={false}>
        <DialogCloseButton />
        <DialogHeader>
          <DialogTitle>{t('shortcuts.title')}</DialogTitle>
          <DialogDescription>{t('shortcuts.description')}</DialogDescription>
        </DialogHeader>

        <dl className="flex flex-col gap-1.5">
          {ROWS.map(([keys, label]) => (
            <div key={keys} className="flex items-center justify-between gap-4 py-0.5">
              <dt className="text-[13px] text-foreground">{t(label)}</dt>
              <dd>
                <kbd className="rounded-md border border-border bg-muted/60 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                  {keys}
                </kbd>
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
