import IconEdit from '~icons/mingcute/edit-2-line';
import IconExternal from '~icons/mingcute/external-link-line';
import IconDelete from '~icons/mingcute/delete-2-line';
import IconLoading from '~icons/mingcute/loading-line';
import { memo } from 'react';
import type { DragEventHandler, ReactElement } from 'react';

import { FeedIcon } from '@/modules/feeds';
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
import { openExternal } from '@/shared/lib/open';
import { formatCount } from '@/shared/lib/format';
import { useI18n } from '@/shared/i18n';
import type { FeedSummary } from '@/shared/api/bindings';

const ITEM = 'sidebar-row h-auto w-full justify-start gap-2 px-2 py-1.5 text-sm font-normal';
const ITEM_ACTIVE = 'bg-accent hover:bg-accent';

export interface FeedRowDragProps {
  onDragStart: DragEventHandler<HTMLLIElement>;
  onDragEnd: DragEventHandler<HTMLLIElement>;
  onDragOver: DragEventHandler<HTMLLIElement>;
  onDrop: DragEventHandler<HTMLLIElement>;
}

interface SidebarFeedRowProps {
  feed: FeedSummary;
  active: boolean;
  /** A batch refresh is fetching this feed right now. */
  refreshing: boolean;
  error: string | undefined;
  dragging: boolean;
  dropTarget: boolean;
  dragProps: FeedRowDragProps;
  onSelect: (feed: FeedSummary) => void;
  onEdit: (feed: FeedSummary) => void;
  onRemove: (feed: FeedSummary) => void;
}

function SidebarFeedRowView({
  feed,
  active,
  refreshing,
  error,
  dragging,
  dropTarget,
  dragProps,
  onSelect,
  onEdit,
  onRemove,
}: SidebarFeedRowProps): ReactElement {
  const { t } = useI18n();

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={
          <li
            className={cn(
              'relative',
              dragging && 'opacity-40',
              dropTarget && 'rounded-md ring-1 ring-primary/40',
            )}
            onKeyDown={openContextMenuOnKey}
            draggable
            {...dragProps}
          />
        }
      >
        <Button
          type="button"
          variant="ghost"
          aria-current={active ? 'page' : undefined}
          aria-busy={refreshing || undefined}
          onClick={() => onSelect(feed)}
          className={cn(ITEM, active && ITEM_ACTIVE)}
        >
          <FeedIcon
            feedId={feed.id}
            title={feed.title}
            declaredUrl={feed.iconUrl}
            failed={error !== undefined}
          />
          <span className="flex-1 truncate text-left" title={feed.title}>
            {feed.title}
          </span>
          {feed.tags.length > 0 ? (
            <span className="max-w-[45%] min-w-0 shrink truncate text-[11px] text-muted-foreground">
              {feed.tags[0]?.name}
            </span>
          ) : null}
          {/* The same turning glyph the refresh button uses: a row mid-fetch says so
              where the reader is looking, instead of only in a header counter. */}
          {refreshing ? (
            <IconLoading
              aria-hidden
              className="refresh-busy size-[13px] shrink-0 text-muted-foreground"
            />
          ) : null}
          {feed.unread > 0 ? (
            <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
              {formatCount(feed.unread)}
            </span>
          ) : null}
        </Button>

        {error ? (
          <p className="px-2 pb-1.5 text-[11px] leading-tight text-destructive">{error}</p>
        ) : null}
      </ContextMenuTrigger>

      <ContextMenuContent className="w-44">
        <ContextMenuItem onClick={() => void openExternal(feed.siteUrl ?? feed.url)}>
          <IconExternal aria-hidden className="size-[15px]" />
          {t('sidebar.feedMenu.visit')}
        </ContextMenuItem>
        <ContextMenuItem onClick={() => onEdit(feed)}>
          <IconEdit aria-hidden className="size-[15px]" />
          {t('sidebar.feedMenu.group')}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem variant="destructive" onClick={() => onRemove(feed)}>
          <IconDelete aria-hidden className="size-[15px]" />
          {t('sidebar.feedMenu.remove')}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

export const SidebarFeedRow = memo(SidebarFeedRowView);
