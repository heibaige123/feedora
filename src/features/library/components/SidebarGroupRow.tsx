import IconDelete from '~icons/mingcute/delete-2-line';
import IconEdit from '~icons/mingcute/edit-2-line';
import IconFolderOpen from '~icons/mingcute/folder-open-fill';
import IconFolder from '~icons/mingcute/folder-fill';
import IconInbox from '~icons/mingcute/inbox-line';
import type { DragEventHandler, ReactElement } from 'react';

import { Button } from '@/shared/ui/button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/shared/ui/context-menu';
import { cn } from '@/shared/lib/utils';
import { openContextMenuOnKey } from '@/shared/lib/contextMenuKeyboard';
import { formatCount } from '@/shared/lib/format';
import { useI18n } from '@/shared/i18n';
import type { CategorySummary } from '@/shared/api/bindings';

const ITEM = 'sidebar-row h-auto w-full justify-start gap-2 px-2 py-1.5 text-sm font-normal';
const NO_SELF_BG =
  'bg-transparent hover:bg-transparent dark:hover:bg-transparent aria-expanded:bg-transparent';

interface SidebarGroupRowProps {
  group: CategorySummary;
  folded: boolean;
  active: boolean;
  dragging: boolean;
  dropTarget: boolean;
  dragProps: {
    onDragStart: DragEventHandler<HTMLDivElement>;
    onDragEnd: DragEventHandler<HTMLDivElement>;
    onDragOver: DragEventHandler<HTMLDivElement>;
    onDrop: DragEventHandler<HTMLDivElement>;
  };
  ungrouped?: boolean;
  draggable?: boolean;
  onSelect: () => void;
  onToggleFold: () => void;
  onRename?: () => void;
  onRemove?: () => void;
}

export function SidebarGroupRow({
  group,
  folded,
  active,
  dragging,
  dropTarget,
  dragProps,
  ungrouped = false,
  draggable = true,
  onSelect,
  onToggleFold,
  onRename,
  onRemove,
}: SidebarGroupRowProps): ReactElement {
  const { t } = useI18n();

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={
          <div
            className={cn(
              'group/row relative flex items-center rounded-lg transition-colors',
              active ? 'bg-accent hover:bg-accent' : 'hover:bg-muted',
              dragging && 'opacity-40',
              dropTarget && 'ring-1 ring-primary/40',
            )}
            onKeyDown={openContextMenuOnKey}
            draggable={draggable}
            {...(draggable ? dragProps : {})}
          />
        }
      >
        <Button
          type="button"
          variant="ghost"
          aria-expanded={!folded}
          aria-current={active ? 'page' : undefined}
          title={folded ? t('sidebar.group.expandShort') : t('sidebar.group.collapseShort')}
          onClick={() => {
            onSelect();
            onToggleFold();
          }}
          className={cn(ITEM, 'min-w-0 flex-1 font-medium', NO_SELF_BG)}
        >
          <span className="grid size-4 shrink-0 place-items-center">
            {ungrouped ? (
              <IconInbox
                aria-hidden
                className="size-[15px] text-muted-foreground transition-colors group-hover/row:text-foreground"
              />
            ) : folded ? (
              <IconFolder
                aria-hidden
                className="size-[15px] text-muted-foreground transition-colors group-hover/row:text-foreground"
              />
            ) : (
              <IconFolderOpen
                aria-hidden
                className="size-[15px] text-muted-foreground transition-colors group-hover/row:text-foreground"
              />
            )}
          </span>
          <span className="flex-1 truncate text-left" title={group.name}>
            {group.name}
          </span>
          {group.unread > 0 ? (
            <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
              {formatCount(group.unread)}
            </span>
          ) : null}
        </Button>
      </ContextMenuTrigger>

      <ContextMenuContent className="w-44">
        <ContextMenuItem onClick={onToggleFold}>
          {folded ? t('sidebar.group.expandShort') : t('sidebar.group.collapseShort')}
        </ContextMenuItem>
        {onRename ? (
          <ContextMenuItem onClick={onRename}>
            <IconEdit aria-hidden className="size-[15px]" />
            {t('sidebar.group.rename')}
          </ContextMenuItem>
        ) : null}
        {onRemove ? (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem variant="destructive" onClick={onRemove}>
              <IconDelete aria-hidden className="size-[15px]" />
              {t('sidebar.group.remove')}
            </ContextMenuItem>
          </>
        ) : null}
      </ContextMenuContent>
    </ContextMenu>
  );
}
