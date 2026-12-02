import IconClose from '~icons/mingcute/close-line';
import type { ReactElement } from 'react';

import { Button } from '@/shared/ui/button';
import { DialogClose } from '@/shared/ui/dialog';
import { useI18n } from '@/shared/i18n';

export function DialogCloseButton(): ReactElement {
  const { t } = useI18n();

  return (
    <DialogClose
      data-slot="dialog-close"
      aria-label={t('common.close')}
      title={t('common.close')}
      render={<Button variant="ghost" className="absolute top-2 right-2" size="icon-sm" />}
    >
      <IconClose aria-hidden className="size-[16px]" />
    </DialogClose>
  );
}
