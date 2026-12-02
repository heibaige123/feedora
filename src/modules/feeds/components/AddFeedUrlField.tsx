import IconClose from '~icons/mingcute/close-line';
import type { ReactElement, RefObject } from 'react';

import { Textarea } from '@/shared/ui/textarea';
import { useI18n } from '@/shared/i18n';

interface AddFeedUrlFieldProps {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  value: string;
  busy: boolean;
  invalid: boolean;
  onChange: (value: string) => void;
  onSubmit: (force: boolean) => void;
}

export function AddFeedUrlField({
  inputRef,
  value,
  busy,
  invalid,
  onChange,
  onSubmit,
}: AddFeedUrlFieldProps): ReactElement {
  const { t } = useI18n();

  return (
    <div className="relative">
      <Textarea
        ref={inputRef}
        autoFocus
        rows={2}
        value={value}
        disabled={busy}
        onChange={(event) => onChange(event.target.value)}
        placeholder="https://example.com"
        aria-label={t('addFeed.urlLabel')}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={invalid ? 'add-feed-error' : undefined}
        className="min-h-20 resize-none pr-9"
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          if (event.metaKey || event.ctrlKey) {
            event.preventDefault();
            onSubmit(true);
            return;
          }
          if (!event.shiftKey && !value.includes('\n')) {
            event.preventDefault();
            onSubmit(false);
          }
        }}
      />
      {value ? (
        <button
          type="button"
          aria-label={t('addFeed.clearLabel')}
          title={t('addFeed.clear')}
          disabled={busy}
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
          className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
        >
          <IconClose aria-hidden className="size-[16px]" />
        </button>
      ) : null}
    </div>
  );
}
