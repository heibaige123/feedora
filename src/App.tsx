import { useCallback, useMemo, useState } from 'react';
import type { ReactElement } from 'react';

import { AddFeedDialog } from '@/components/AddFeedDialog';
import { FeedEditDialog } from '@/components/FeedEditDialog';
import { ArticleList } from '@/components/ArticleList';
import { ReaderPane } from '@/components/ReaderPane';
import { SettingsDialog } from '@/components/SettingsDialog';
import { ShortcutSheet } from '@/components/ShortcutSheet';
import { AppLayout } from '@/components/AppLayout';
import { Sidebar } from '@/components/Sidebar';
import {
  GroupNameDialog,
  RemoveFeedDialog,
  RemoveGroupDialog,
  TagNameDialog,
} from '@/components/LibraryDialogs';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useLibrary } from '@/features/useLibrary';
import { useAppInfo } from '@/features/useAppInfo';
import { useAppShortcuts } from '@/features/useAppShortcuts';
import { useSettingsMenuCommand } from '@/features/useSettingsMenu';
import { useHeading } from '@/features/useHeading';
import { useTransfer } from '@/features/useTransfer';
import { useAutoRefresh } from '@/features/useAutoRefresh';
import { useSidebarWidth } from '@/features/useSidebarWidth';
import { useListWidth } from '@/features/useListWidth';
import { useViewportWidth } from '@/features/useViewportWidth';
import { SIDEBAR_DRAWER_MAX_WIDTH, THREE_PANE_MIN_WIDTH } from '@/lib/layout';
import { usePreferences } from '@/stores/preferences';
import type { AddResult, CategorySummary, FeedSummary, TagSummary } from '@/bindings';
import type { Selection } from '@/lib/selection';
import type { ReaderOptions } from '@/lib/readerDocument';

export function App(): ReactElement {
  const preferences = usePreferences();
  const library = useLibrary();
  useAutoRefresh(preferences.preferences, library.refreshAll);
  const transfer = useTransfer({ onDataChanged: () => void library.reload() });
  const [addOpen, setAddOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const appInfo = useAppInfo();
  const [pendingRemoval, setPendingRemoval] = useState<FeedSummary | null>(null);
  const [pendingEdit, setPendingEdit] = useState<FeedSummary | null>(null);
  const [pendingGroupRemoval, setPendingGroupRemoval] = useState<CategorySummary | null>(null);
  const [groupPrompt, setGroupPrompt] = useState<{
    name: string;
    group: CategorySummary | null;
  } | null>(null);
  const [pendingTagRename, setPendingTagRename] = useState<TagSummary | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const viewport = useViewportWidth();
  const isDrawer = viewport <= SIDEBAR_DRAWER_MAX_WIDTH;
  const isThreePane = viewport >= THREE_PANE_MIN_WIDTH;
  const sidebarWidth = useSidebarWidth();
  const listWidth = useListWidth(sidebarWidth.width, viewport);

  const openCreateGroup = useCallback(() => setGroupPrompt({ name: '', group: null }), []);
  const openRenameGroup = useCallback(
    (group: CategorySummary) => setGroupPrompt({ name: group.name, group }),
    [],
  );

  const openOverDrawer = useCallback((setOpen: (next: boolean) => void): void => {
    setOpen(true);
    setSidebarOpen(false);
  }, []);
  const addOverlay = useCallback(() => openOverDrawer(setAddOpen), [openOverDrawer]);
  const openSettings = useCallback(() => openOverDrawer(setSettingsOpen), [openOverDrawer]);

  useSettingsMenuCommand(openSettings);

  const heading = useHeading({
    selection: library.selection,
    feeds: library.feeds,
    groups: library.groups,
    tags: library.tags,
    lastSyncedAt: library.lastSyncedAt,
  });

  const selection = library.selection;
  const selectedFeed =
    selection.kind === 'feed'
      ? (library.feeds.find((feed) => feed.id === selection.feedId) ?? null)
      : null;
  const unreadView = selection.kind === 'view' && selection.view === 'unread';
  const starredView = selection.kind === 'view' && selection.view === 'starred';
  const canToggleUnread = !unreadView && !starredView;
  const canMarkAllRead = !starredView && heading.unread > 0;

  const pending = [pendingRemoval, pendingEdit, pendingGroupRemoval, pendingTagRename, groupPrompt];
  const covered = addOpen || settingsOpen || sidebarOpen || pending.some(Boolean);

  const { codeWrap, showCodeLanguage, highlightCode } = preferences.preferences;
  const readerOptions = useMemo<ReaderOptions>(
    () => ({ codeWrap, showCodeLanguage, highlight: highlightCode }),
    [codeWrap, showCodeLanguage, highlightCode],
  );

  const keyboard = useAppShortcuts({
    library,
    onAdd: addOverlay,
    onSettings: openSettings,
    blocked: covered,
  });

  return (
    <TooltipProvider>
      <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
        <AppLayout
          sidebarWidth={sidebarWidth}
          listWidth={listWidth}
          viewportWidth={viewport}
          isDrawer={isDrawer}
          isThreePane={isThreePane}
          drawerOpen={sidebarOpen}
          onDrawerClose={() => setSidebarOpen(false)}
          sidebar={
            <Sidebar
              feeds={library.feeds}
              groups={library.groups}
              tags={library.tags}
              counts={library.counts}
              selection={library.selection}
              refreshing={library.refreshing}
              feedErrors={library.feedErrors}
              lastSyncedAt={library.lastSyncedAt}
              onSelect={(next: Selection) => {
                library.selectView(next);
                setSidebarOpen(false);
              }}
              onAdd={addOverlay}
              onOpenSettings={openSettings}
              onRefreshAll={() => void library.refreshAll()}
              onEditFeed={setPendingEdit}
              onRemove={setPendingRemoval}
              onCreateGroup={openCreateGroup}
              onRenameGroup={openRenameGroup}
              onDeleteGroup={setPendingGroupRemoval}
              onRenameTag={setPendingTagRename}
              onReorderFeeds={(ids) => void library.reorderFeeds(ids)}
              onReorderGroups={(ids) => void library.reorderGroups(ids)}
            />
          }
          list={
            <ArticleList
              title={heading.title}
              subtitle={heading.subtitle}
              feed={selectedFeed}
              feedFailed={selectedFeed ? Boolean(library.feedErrors[selectedFeed.id]) : false}
              unreadOnly={library.unreadOnly}
              canToggleUnread={canToggleUnread}
              canMarkAllRead={canMarkAllRead}
              refreshing={library.refreshing}
              onRefreshFeed={() => {
                if (selectedFeed) void library.refreshFeed(selectedFeed.id);
              }}
              onToggleUnreadOnly={() => library.setUnreadOnly(!library.unreadOnly)}
              onMarkAllRead={() => void library.markAllRead()}
              articles={library.articles}
              loading={library.loading}
              selectedId={library.selectedId}
              hasFeeds={library.feeds.length > 0}
              showFeedName={library.selection.kind !== 'feed'}
              onOpen={(id) => void library.openArticle(id)}
              onAddFeed={() => setAddOpen(true)}
              hasMore={library.hasMore}
              loadingMore={library.loadingMore}
              onLoadMore={() => void library.loadMore()}
              onOpenSidebar={() => setSidebarOpen(true)}
              error={library.error}
              onDismissError={library.dismissError}
            />
          }
          reader={
            <ReaderPane
              library={library}
              options={readerOptions}
              openMode={preferences.preferences.openMode}
              covered={covered}
            />
          }
        />

        <SettingsDialog
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          preferences={preferences.preferences}
          onThemeChange={preferences.setTheme}
          onDensityChange={preferences.setDensity}
          onCodeWrapChange={preferences.setCodeWrap}
          onShowCodeLanguageChange={preferences.setShowCodeLanguage}
          onHighlightCodeChange={preferences.setHighlightCode}
          onOpenModeChange={preferences.setOpenMode}
          onLocaleChange={preferences.setLocale}
          onRefreshUnitChange={preferences.setRefreshUnit}
          onRefreshCountChange={preferences.setRefreshCount}
          appInfo={appInfo}
          counts={library.counts}
          feedCount={library.feeds.length}
          transfer={transfer}
        />

        <ShortcutSheet open={keyboard.helpOpen} onOpenChange={keyboard.setHelpOpen} />

        <RemoveFeedDialog
          feed={pendingRemoval}
          onOpenChange={(open) => {
            if (!open) setPendingRemoval(null);
          }}
          onConfirm={(feed) => {
            setPendingRemoval(null);
            void library.removeFeed(feed.id);
          }}
        />

        <FeedEditDialog
          feed={pendingEdit}
          groups={library.groups}
          tags={library.tags}
          onOpenChange={(open) => {
            if (!open) setPendingEdit(null);
          }}
          onCreateGroup={library.createGroup}
          onSave={(groupId, tags, paused) => {
            const feed = pendingEdit;
            if (!feed) return;
            void (async () => {
              await library.setFeedGroup(feed.id, groupId);
              await library.setFeedTags(feed.id, tags);
              if (paused !== feed.isPaused) await library.setPaused(feed.id, paused);
            })();
          }}
        />

        <GroupNameDialog
          prompt={groupPrompt}
          onOpenChange={(open) => {
            if (!open) setGroupPrompt(null);
          }}
          onSubmit={(name, group) => {
            setGroupPrompt(null);
            if (group) void library.renameGroup(group.id, name);
            else void library.createGroup(name);
          }}
        />

        <TagNameDialog
          tag={pendingTagRename}
          onOpenChange={(open) => {
            if (!open) setPendingTagRename(null);
          }}
          onSubmit={(tag, name) => {
            setPendingTagRename(null);
            void library.renameTag(tag.id, name);
          }}
        />

        <RemoveGroupDialog
          group={pendingGroupRemoval}
          onOpenChange={(open) => {
            if (!open) setPendingGroupRemoval(null);
          }}
          onConfirm={(group) => {
            setPendingGroupRemoval(null);
            if (
              library.selection.kind === 'category' &&
              library.selection.categoryId === group.id
            ) {
              library.selectView({ kind: 'view', view: 'all' });
            }
            void library.removeGroup(group.id);
          }}
        />

        <AddFeedDialog
          open={addOpen}
          groups={library.groups}
          tags={library.tags}
          onOpenChange={setAddOpen}
          onCreateGroup={library.createGroup}
          onAdded={(result: AddResult, placement) => {
            void library.afterFeedAdded(result, placement);
          }}
          onOpenFeed={(feedId) => library.selectView({ kind: 'feed', feedId })}
        />
      </div>
    </TooltipProvider>
  );
}
