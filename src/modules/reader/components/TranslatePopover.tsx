import IconTranslate from '~icons/mingcute/translate-2-line';
import { useState } from 'react';
import type { ReactElement } from 'react';

import { Button } from '@/shared/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/shared/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { Switch } from '@/shared/ui/switch';
import { useI18n } from '@/shared/i18n';
import { LANGUAGES, isLanguageCode, languageKey } from '@/shared/lib/languages';
import type { LanguageCode } from '@/shared/lib/languages';
import type { TranslationChoice } from '../hooks/useTranslateChoice';

interface TranslatePopoverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial: TranslationChoice;
  onConfirm: (choice: TranslationChoice) => void;
  disabled: boolean;
}

function LanguageSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: LanguageCode;
  onChange: (code: LanguageCode) => void;
}): ReactElement {
  const { t } = useI18n();
  const options = LANGUAGES.map((code) => ({ code, label: t(languageKey(code)) }));
  return (
    <Select
      items={options.map((option) => ({ value: option.code, label: option.label }))}
      value={value}
      onValueChange={(next) => {
        if (isLanguageCode(next)) onChange(next);
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label={label}
        className="h-7 w-32 shrink-0 rounded-lg! text-[13px]"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent
        align="end"
        alignItemWithTrigger={false}
        sideOffset={4}
        className="rounded-xl p-1 shadow-none"
      >
        {options.map((option) => (
          <SelectItem key={option.code} value={option.code} className="h-8 pl-2 text-[13px]">
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

// A panel off the toolbar, not a modal: the article stays readable and scrollable
// behind it, and the answers are three fields, not a task that needs the screen.
export function TranslatePopover({
  open,
  onOpenChange,
  initial,
  onConfirm,
  disabled,
}: TranslatePopoverProps): ReactElement {
  const { t } = useI18n();
  const [source, setSource] = useState(initial.source);
  const [target, setTarget] = useState(initial.target);
  const [replace, setReplace] = useState(initial.replace);
  // Reopening starts from the article that is open now, not from the last click:
  // the detected language belongs to the body, not to the panel.
  const [openFor, setOpenFor] = useState(open);
  if (openFor !== open) {
    setOpenFor(open);
    if (open) {
      setSource(initial.source);
      setTarget(initial.target);
      setReplace(initial.replace);
    }
  }

  const submit = (): void => {
    onConfirm({ source, target, replace });
    onOpenChange(false);
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t('reader.translate')}
            disabled={disabled}
          />
        }
      >
        <IconTranslate aria-hidden className="size-[16px]" />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="bottom"
        sideOffset={6}
        className="w-80 max-w-[calc(100vw-2rem)] gap-3 p-3"
      >
        <PopoverHeader>
          <PopoverTitle className="text-[13px]">{t('reader.translateTitle')}</PopoverTitle>
          <PopoverDescription className="text-[11px] leading-snug">
            {t('reader.translateDescription')}
          </PopoverDescription>
        </PopoverHeader>
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[13px] leading-tight">{t('reader.translateSource')}</p>
            <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
              {t('reader.translateDetected', { language: t(languageKey(initial.source)) })}
            </p>
          </div>
          <LanguageSelect label={t('reader.translateSource')} value={source} onChange={setSource} />
        </div>
        <div className="flex min-w-0 items-center justify-between gap-3">
          <p className="min-w-0 text-[13px] leading-tight">{t('reader.translateTarget')}</p>
          <LanguageSelect label={t('reader.translateTarget')} value={target} onChange={setTarget} />
        </div>
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[13px] leading-tight">{t('reader.translateReplace')}</p>
            <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
              {t('reader.translateReplaceHint')}
            </p>
          </div>
          <Switch
            size="sm"
            aria-label={t('reader.translateReplace')}
            checked={replace}
            onCheckedChange={setReplace}
          />
        </div>
        <div className="flex justify-end gap-2 pt-0.5">
          <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button type="button" size="sm" onClick={submit}>
            {t('reader.translateAction')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
