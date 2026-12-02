import { Popover } from '@base-ui/react/popover';
import IconPlus from '~icons/mingcute/add-line';
import IconCheck from '~icons/mingcute/check-line';
import IconChevron from '~icons/mingcute/down-line';
import { useId, useRef, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';

import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { useI18n } from '@/shared/i18n';
import { tagOptions, toggleTagName } from '@/features/taxonomy/lib/taxonomy';
import { cn } from '@/shared/lib/utils';
import type { CategorySummary, TagSummary } from '@/shared/api/bindings';

interface DraftProps {
  label: string;
  labelledBy?: string;
  draft: string;
  onDraftChange: (draft: string) => void;
  onCommit: (name: string) => void;
  side?: 'top' | 'bottom';
  disabled?: boolean;
}

interface PickerShellProps extends DraftProps {
  summary: string;
  muted: boolean;
  createPlaceholder: string;
  createLabel: string;
  createInputLabel: string;
  children: (close: () => void) => ReactNode;
}

function PickerShell({
  label,
  labelledBy,
  summary,
  muted,
  createPlaceholder,
  createLabel,
  createInputLabel,
  draft,
  onDraftChange,
  onCommit,
  side = 'bottom',
  disabled,
  children,
}: PickerShellProps): ReactElement {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const valueId = useId();
  const [open, setOpen] = useState(false);

  const submit = (): void => {
    const name = draft.trim();
    if (name === '') return;
    onCommit(name);
    inputRef.current?.focus();
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        disabled={disabled}
        aria-labelledby={labelledBy === undefined ? undefined : `${labelledBy} ${valueId}`}
        render={
          <Button
            type="button"
            variant="outline"
            className="h-8 w-full justify-between gap-2 px-2.5 font-normal"
          />
        }
      >
        <span id={valueId} className={cn('truncate', muted && 'text-muted-foreground')}>
          {summary}
        </span>
        <IconChevron aria-hidden className="size-[16px] shrink-0 text-muted-foreground" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side={side} sideOffset={4} align="start" className="isolate z-50">
          <Popover.Popup
            aria-label={label}
            className="flex max-h-(--available-height) w-(--anchor-width) min-w-52 origin-(--transform-origin) flex-col overflow-hidden rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-none duration-100 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
          >
            <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain">
              {children(() => setOpen(false))}
            </div>
            <div className="mt-1 flex items-center gap-1 border-t border-border pt-1.5">
              <Input
                ref={inputRef}
                value={draft}
                disabled={disabled}
                placeholder={createPlaceholder}
                aria-label={createInputLabel}
                className="h-7 text-xs"
                onChange={(event) => onDraftChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return;
                  event.preventDefault();
                  submit();
                }}
              />
              <Button
                type="button"
                size="icon-sm"
                aria-label={createLabel}
                disabled={disabled || draft.trim() === ''}
                onClick={submit}
              >
                <IconPlus aria-hidden className="size-[16px]" />
              </Button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function OptionRow({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}): ReactElement {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'flex h-8 w-full shrink-0 items-center gap-2 rounded-md px-2 text-left text-[13px] transition-colors outline-none',
        'hover:bg-muted focus-visible:bg-accent focus-visible:text-accent-foreground',
        selected && 'bg-accent text-accent-foreground',
      )}
    >
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {selected ? <IconCheck aria-hidden className="size-[16px] shrink-0" /> : null}
    </button>
  );
}

interface GroupPickerProps extends DraftProps {
  groups: CategorySummary[];
  value: string | null;
  onChange: (groupId: string | null) => void;
}

export function GroupPicker({
  groups,
  value,
  onChange,
  ...draftProps
}: GroupPickerProps): ReactElement {
  const { t } = useI18n();
  const current = groups.find((group) => group.id === value)?.name;

  return (
    <PickerShell
      {...draftProps}
      summary={current ?? t('sidebar.ungrouped')}
      muted={false}
      createPlaceholder={t('taxonomy.newGroup')}
      createLabel={t('taxonomy.addGroup')}
      createInputLabel={t('taxonomy.newGroupLabel')}
    >
      {(close) => (
        <div role="group" aria-label={draftProps.label} className="flex flex-col gap-0.5">
          <OptionRow
            selected={value === null}
            onClick={() => {
              onChange(null);
              close();
            }}
          >
            {t('sidebar.ungrouped')}
          </OptionRow>
          {groups.map((group) => (
            <OptionRow
              key={group.id}
              selected={group.id === value}
              onClick={() => {
                onChange(group.id);
                close();
              }}
            >
              {group.name}
            </OptionRow>
          ))}
        </div>
      )}
    </PickerShell>
  );
}

interface TagPickerProps extends DraftProps {
  tags: TagSummary[];
  value: string[];
  onChange: (names: string[]) => void;
}

export function TagPicker({ tags, value, onChange, ...draftProps }: TagPickerProps): ReactElement {
  const { t } = useI18n();
  const options = tagOptions(tags, value);

  return (
    <PickerShell
      {...draftProps}
      summary={
        value.length > 0 ? value.join(t('taxonomy.separator')) : t('taxonomy.tagsPlaceholder')
      }
      muted={value.length === 0}
      createPlaceholder={t('taxonomy.newTag')}
      createLabel={t('taxonomy.addTag')}
      createInputLabel={t('taxonomy.newTagLabel')}
    >
      {() => (
        <div role="group" aria-label={draftProps.label} className="flex flex-col gap-0.5">
          {options.length === 0 ? (
            <p className="px-2 py-1.5 text-xs text-muted-foreground">{t('taxonomy.noTags')}</p>
          ) : (
            options.map((option) => (
              <OptionRow
                key={option.name}
                selected={option.selected}
                onClick={() => onChange(toggleTagName(value, option.name))}
              >
                {option.name}
              </OptionRow>
            ))
          )}
        </div>
      )}
    </PickerShell>
  );
}
