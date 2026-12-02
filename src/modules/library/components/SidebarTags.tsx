import { Popover } from '@base-ui/react/popover';
import IconCheck from '~icons/mingcute/check-line';
import IconChevron from '~icons/mingcute/down-line';
import IconEdit from '~icons/mingcute/edit-2-line';
import IconTag from '~icons/mingcute/tag-line';
import { useState } from 'react';
import type { ReactElement } from 'react';

import { Button } from '@/shared/ui/button';
import { formatCount } from '@/shared/lib/format';
import { useI18n } from '@/shared/i18n';
import { cn } from '@/shared/lib/utils';
import type { TagSummary } from '@/shared/api/bindings';

const ITEM = 'sidebar-row h-auto w-full justify-start gap-2 px-2 py-1.5 text-sm font-normal';
const ITEM_ACTIVE = 'bg-accent hover:bg-accent';

interface SidebarTagsProps {
  tags: TagSummary[];
  selectedIds: string[];
  onToggle: (tagId: string) => void;
  onClear: () => void;
  onRename: (tag: TagSummary) => void;
}

export function SidebarTags({
  tags,
  selectedIds,
  onToggle,
  onClear,
  onRename,
}: SidebarTagsProps): ReactElement {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const selected = new Set(selectedIds);
  const active = selectedIds.length > 0;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        render={
          <Button
            type="button"
            variant="ghost"
            aria-current={active ? 'page' : undefined}
            title={active ? t('sidebar.tagsSelected', { count: selectedIds.length }) : undefined}
            className={cn(ITEM, active && ITEM_ACTIVE)}
          />
        }
      >
        <IconTag aria-hidden className="size-[16px] shrink-0" />
        <span className="flex-1 truncate text-left">{t('sidebar.tags')}</span>
        {active ? (
          <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
            {selectedIds.length}
          </span>
        ) : null}
        <IconChevron
          aria-hidden
          className="size-[14px] shrink-0 text-muted-foreground transition-transform in-data-popup-open:rotate-180"
        />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" sideOffset={4} align="start" className="isolate z-50">
          <Popover.Popup
            aria-label={t('sidebar.tags')}
            className="flex max-h-(--available-height) w-max min-w-52 origin-(--transform-origin) flex-col overflow-hidden rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
          >
            <div
              role="group"
              aria-label={t('sidebar.tags')}
              className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain"
            >
              {tags.map((tag) => {
                const isSelected = selected.has(tag.id);
                return (
                  <div
                    key={tag.id}
                    className={cn(
                      'group/tag flex h-8 shrink-0 items-center rounded-md transition-colors',
                      isSelected
                        ? 'bg-accent text-accent-foreground'
                        : 'focus-within:bg-muted hover:bg-muted',
                    )}
                  >
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      title={t('sidebar.tagTitle', { name: tag.name, count: tag.feedCount })}
                      onClick={() => onToggle(tag.id)}
                      className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left text-[13px] outline-none"
                    >
                      <span className="min-w-0 flex-1 truncate">{tag.name}</span>
                      {tag.unread > 0 ? (
                        <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                          {formatCount(tag.unread)}
                        </span>
                      ) : null}
                      {isSelected ? (
                        <IconCheck aria-hidden className="size-[16px] shrink-0" />
                      ) : null}
                    </button>
                    <button
                      type="button"
                      aria-label={t('sidebar.renameTagOf', { name: tag.name })}
                      title={t('sidebar.renameTag')}
                      onClick={() => {
                        setOpen(false);
                        onRename(tag);
                      }}
                      className="mr-1 grid size-5 shrink-0 place-items-center rounded-md text-muted-foreground opacity-0 transition-opacity group-hover/tag:opacity-100 focus-visible:opacity-100"
                    >
                      <IconEdit aria-hidden className="size-[12px]" />
                    </button>
                  </div>
                );
              })}
            </div>
            {active ? (
              <div className="mt-1 border-t border-border pt-1">
                <button
                  type="button"
                  onClick={onClear}
                  className="flex h-8 w-full items-center rounded-md px-2 text-left text-[13px] text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:bg-accent focus-visible:text-accent-foreground"
                >
                  {t('sidebar.tagsClear')}
                </button>
              </div>
            ) : null}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
