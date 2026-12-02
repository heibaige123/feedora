import IconAdd from '~icons/mingcute/add-line';
import IconDotCircle from '~icons/mingcute/dot-circle-line';
import IconEdit from '~icons/mingcute/edit-2-line';
import IconFolder from '~icons/mingcute/folder-line';
import IconInbox from '~icons/mingcute/inbox-line';
import IconRefresh from '~icons/mingcute/refresh-1-line';
import IconSettings from '~icons/mingcute/settings-3-line';
import IconStar from '~icons/mingcute/star-line';
import type { ReactElement } from 'react';

import { SidebarFeeds } from './SidebarFeeds';
import { Button } from '@/shared/ui/button';
import { useIsDrawer } from '@/app/shell/useIsDrawer';
import { Separator } from '@/shared/ui/separator';
import { cn } from '@/shared/lib/utils';
import { formatCount, formatRelative } from '@/shared/lib/format';
import { useI18n } from '@/shared/i18n';
import type { CategorySummary, Counts, FeedSummary, TagSummary } from '@/shared/api/bindings';
import type { Selection } from '@/shared/lib/selection';

type ViewId = 'all' | 'unread' | 'starred';

const VIEW_ORDER = [
  { view: 'unread', icon: IconDotCircle },
  { view: 'all', icon: IconInbox },
  { view: 'starred', icon: IconStar },
] as const;

const ITEM = 'sidebar-row h-auto w-full justify-start gap-2 px-2 py-1.5 text-sm font-normal';
const ITEM_ACTIVE = 'bg-accent hover:bg-accent';

interface SidebarProps {
  feeds: FeedSummary[];
  groups: CategorySummary[];
  tags: TagSummary[];
  counts: Counts | null;
  selection: Selection;
  refreshing: boolean;
  feedErrors: Record<string, string>;
  lastSyncedAt: string | null;
  onSelect: (selection: Selection) => void;
  onAdd: () => void;
  onOpenSettings: () => void;
  onRefreshAll: () => void;
  onEditFeed: (feed: FeedSummary) => void;
  onRemove: (feed: FeedSummary) => void;
  onCreateGroup: () => void;
  onRenameGroup: (group: CategorySummary) => void;
  onDeleteGroup: (group: CategorySummary) => void;
  onRenameTag: (tag: TagSummary) => void;
  onReorderFeeds: (feedIds: string[]) => void;
  onReorderGroups: (groupIds: string[]) => void;
}

export function Sidebar({
  feeds,
  groups,
  tags,
  counts,
  selection,
  refreshing,
  feedErrors,
  lastSyncedAt,
  onSelect,
  onAdd,
  onOpenSettings,
  onRefreshAll,
  onEditFeed,
  onRemove,
  onCreateGroup,
  onRenameGroup,
  onDeleteGroup,
  onRenameTag,
  onReorderFeeds,
  onReorderGroups,
}: SidebarProps): ReactElement {
  const { t, locale } = useI18n();
  const isDrawer = useIsDrawer();
  const isViewActive = (view: ViewId): boolean =>
    selection.kind === 'view' && selection.view === view;

  return (
    <aside className="flex h-full min-h-0 w-full flex-col bg-background">
      <a
        href="#article-list"
        className="fixed top-2 left-2 z-50 -translate-y-16 rounded-md bg-card px-3 py-1.5 text-xs ring-1 ring-border transition-transform focus:translate-y-0"
      >
        {t('app.skipToArticles')}
      </a>
      <header
        data-tauri-drag-region="deep"
        className={cn(
          'titlebar-inset touch-bar flex h-11 shrink-0 items-center justify-end gap-1',
          isDrawer ? 'pr-12' : 'pr-2',
        )}
      >
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('sidebar.refreshAllLabel')}
          title={
            lastSyncedAt
              ? t('sidebar.refreshAllSynced', { when: formatRelative(lastSyncedAt, locale) })
              : t('sidebar.refreshAll')
          }
          disabled={refreshing || feeds.length === 0}
          onClick={onRefreshAll}
        >
          <IconRefresh aria-hidden className={cn('size-[16px]', refreshing && 'animate-spin')} />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('sidebar.addFeed')}
          title={t('sidebar.addFeed')}
          onClick={onAdd}
        >
          <IconAdd aria-hidden className="size-[16px]" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('sidebar.settings')}
          title={t('sidebar.settings')}
          onClick={onOpenSettings}
        >
          <IconSettings aria-hidden className="size-[16px]" />
        </Button>
      </header>

      <nav aria-label={t('sidebar.viewsLabel')} className="flex flex-col gap-0.5 px-2 pt-2">
        {VIEW_ORDER.map(({ view, icon: Icon }) => {
          const active = isViewActive(view);
          const count =
            view === 'all' ? counts?.total : view === 'unread' ? counts?.unread : counts?.starred;
          return (
            <Button
              key={view}
              type="button"
              variant="ghost"
              aria-current={active ? 'page' : undefined}
              onClick={() => onSelect({ kind: 'view', view })}
              className={cn(ITEM, active && ITEM_ACTIVE)}
            >
              <Icon aria-hidden className="size-[16px] shrink-0" />
              <span className="flex-1 truncate text-left">{t(`sidebar.view.${view}`)}</span>
              {count ? (
                <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                  {formatCount(count)}
                </span>
              ) : null}
            </Button>
          );
        })}
      </nav>

      {tags.length > 0 ? (
        <>
          <Separator className="mx-2 my-3 w-auto" />
          <div className="flex flex-col gap-1.5 px-2">
            <h2 className="px-2 text-[11px] font-medium text-muted-foreground">
              {t('sidebar.tags')}
            </h2>
            <div className="flex flex-wrap gap-1 px-1">
              {tags.map((tag) => {
                const active = selection.kind === 'tag' && selection.tagId === tag.id;
                return (
                  <div
                    key={tag.id}
                    className={cn(
                      'group/tag flex h-6 max-w-full items-center rounded-full border border-border transition-colors',
                      active
                        ? 'border-primary/40 bg-accent text-accent-foreground'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}
                  >
                    <button
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      title={t('sidebar.tagTitle', { name: tag.name, count: tag.feedCount })}
                      onClick={() => onSelect({ kind: 'tag', tagId: tag.id })}
                      className="relative flex h-full min-w-0 items-center truncate rounded-l-full pr-1 pl-2 text-[11px] after:absolute after:inset-x-0 after:-inset-y-px after:content-['']"
                    >
                      {tag.name}
                    </button>
                    <button
                      type="button"
                      aria-label={t('sidebar.renameTagOf', { name: tag.name })}
                      title={t('sidebar.renameTag')}
                      onClick={() => onRenameTag(tag)}
                      className="relative mr-1 grid size-4 shrink-0 place-items-center rounded-full opacity-0 transition-opacity after:absolute after:-inset-1 after:content-[''] group-hover/tag:opacity-100 focus-visible:opacity-100"
                    >
                      <IconEdit aria-hidden className="size-[12px]" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      ) : null}

      <Separator className="mx-2 my-3 w-auto" />

      <div className="flex min-h-0 flex-1 flex-col px-2">
        <div className="flex items-center justify-between px-2 pb-1">
          <h2 className="text-[11px] font-medium text-muted-foreground">{t('sidebar.feeds')}</h2>
          <div className="flex items-center gap-1">
            <span className="text-[11px] tabular-nums text-muted-foreground">{feeds.length}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t('sidebar.newGroup')}
              title={t('sidebar.newGroup')}
              onClick={onCreateGroup}
            >
              <IconFolder aria-hidden className="size-[15px]" />
            </Button>
          </div>
        </div>

        {feeds.length === 0 ? (
          <p className="px-2 py-1 text-xs leading-relaxed text-muted-foreground">
            {t('sidebar.empty')}
          </p>
        ) : (
          <SidebarFeeds
            feeds={feeds}
            groups={groups}
            selection={selection}
            feedErrors={feedErrors}
            onSelect={onSelect}
            onEdit={onEditFeed}
            onRemove={onRemove}
            onRenameGroup={onRenameGroup}
            onDeleteGroup={onDeleteGroup}
            onReorderFeeds={onReorderFeeds}
            onReorderGroups={onReorderGroups}
          />
        )}
      </div>
    </aside>
  );
}
