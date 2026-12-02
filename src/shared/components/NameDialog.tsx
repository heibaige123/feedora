import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';

import { DialogCloseButton } from '@/shared/components/DialogCloseButton';
import { Button } from '@/shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { useI18n } from '@/shared/i18n';

interface NameDialogProps {
  initialName: string;
  title: string;
  description: string;
  placeholder: string;
  inputLabel: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (name: string) => void;
}

export function NameDialog({
  initialName,
  title,
  description,
  placeholder,
  inputLabel,
  open,
  onOpenChange,
  onSubmit,
}: NameDialogProps): ReactElement {
  const { t } = useI18n();
  const [name, setName] = useState(initialName);
  const [forName, setForName] = useState(initialName);

  useEffect(() => {
    if (open) return;
    setName(initialName);
    setForName(initialName);
  }, [open, initialName]);

  if (open && forName !== initialName) {
    setForName(initialName);
    setName(initialName);
  }

  const submit = (): void => {
    const trimmed = name.trim();
    if (trimmed === '') return;
    onSubmit(trimmed);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>
        <DialogCloseButton />
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <Input
          autoFocus
          value={name}
          placeholder={placeholder}
          aria-label={inputLabel}
          maxLength={24}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              submit();
            }
          }}
        />
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button type="button" onClick={submit} disabled={name.trim() === ''}>
            {t('common.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
