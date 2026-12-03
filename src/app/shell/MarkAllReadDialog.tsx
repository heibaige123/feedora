import type { ReactElement } from 'react';

import { useI18n } from '@/shared/i18n';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/ui/alert-dialog';

interface MarkAllReadDialogProps {
  open: boolean;
  unread: number;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

// The tray cannot ask a question, so its "mark all read" item lands here first.
export function MarkAllReadDialog({
  open,
  unread,
  onOpenChange,
  onConfirm,
}: MarkAllReadDialogProps): ReactElement {
  const { t } = useI18n();

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('tray.confirmTitle')}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('tray.confirmBody', { count: unread })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>
            {t('tray.confirmAction')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
