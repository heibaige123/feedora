import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactElement } from 'react';

import { AppArticleList } from '@/app/shell/AppArticleList';
import { AppLayout } from '@/app/shell/AppLayout';
import { AppSidebar } from '@/app/shell/AppSidebar';
import { MarkAllReadDialog } from '@/app/shell/MarkAllReadDialog';
import { ShortcutSheet } from '@/app/shell/ShortcutSheet';
import { useAppInfo } from '@/app/shell/useAppInfo';
import { useAppShortcuts } from '@/app/shell/useAppShortcuts';
import { useHeading } from '@/app/shell/useHeading';
import { useSettingsMenuCommand } from '@/app/shell/useSettingsMenu';
import { useTray } from '@/app/shell/useTray';
import { AddFeedDialog, FeedEditDialog } from '@/modules/feeds';
import { useAutoRefresh, useLibrary } from '@/modules/library';
import { ReaderPane, type ReaderOptions } from '@/modules/reader';
import { SettingsDialog } from '@/modules/settings';
import {
  GroupNameDialog,
  RemoveFeedDialog,
  RemoveGroupDialog,
  TagNameDialog,
} from '@/modules/taxonomy';
import { useTransfer } from '@/modules/transfer';
import type { AddResult, CategorySummary, FeedSummary, TagSummary } from '@/shared/api/bindings';
import type { Selection } from '@/shared/lib/selection';
import { THREE_PANE_MIN_WIDTH } from '@/shared/lib/layout';
import { usePreferences } from '@/shared/stores/preferences';
import { TooltipProvider } from '@/shared/ui/tooltip';

export function App(): ReactElement {
  const preferences = usePreferences();
  const library = useLibrary();
  const tray = useTray(library);
  useAutoRefresh(preferences.preferences, library.refreshAll);
  const reload = library.reload;
  const replaceLibrary = library.replaceLibrary;
  const onDataChanged = useCallback(() => void reload(), [reload]);
  // A restore replaces the database, so the list refetch is not enough: the reader's
  // cached bodies describe rows that may be gone.
  const onLibraryReplaced = useCallback(() => replaceLibrary(), [replaceLibrary]);
  const transfer = useTransfer({ onDataChanged, onLibraryReplaced });
  const [addOpen, setAddOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const appInfo = useAppInfo();
  const [pendingRemoval, setPendingRemoval] = useState<FeedSummary | null>(null);
  const [pendingEdit, setPendingEdit] = useState<FeedSummary | null>(null);
  const [pendingGroupRemoval, setPendingGroupRemoval] = useState<CategorySummary | null>(null);
  const [pendingGroupRename, setPendingGroupRename] = useState<CategorySummary | null>(null);
  const [pendingTagRename, setPendingTagRename] = useState<TagSummary | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const openSidebar = useCallback(() => setSidebarOpen(true), []);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);
  const openRenameGroup = useCallback((group: CategorySummary) => setPendingGroupRename(group), []);
  const selectFeed = useCallback(
    (feedId: string) => library.selectView({ kind: 'feed', feedId }),
    [library.selectView],
  );

  const openOverDrawer = useCallback((setOpen: (next: boolean) => void): void => {
    setOpen(true);
    setSidebarOpen(false);
  }, []);
  const addOverlay = useCallback(() => openOverDrawer(setAddOpen), [openOverDrawer]);
  const openSettings = useCallback(() => openOverDrawer(setSettingsOpen), [openOverDrawer]);

  useSettingsMenuCommand(openSettings);

  // A scope switch replaces the list, so the reader starts on its first row
  // instead of an empty pane. Below three panes the reader is a full-screen
  // overlay: opening it there would hide the list the reader just asked for.
  const openArticle = library.openArticle;
  const listGeneration = library.listGeneration;
  const articles = library.articles;
  useEffect(() => {
    if (listGeneration === 0 || window.innerWidth < THREE_PANE_MIN_WIDTH) return;
    const first = articles[0];
    if (first) void openArticle(first.id);
  }, [listGeneration]);

  const heading = useHeading({
    selection: library.selection,
    feeds: library.feeds,
    groups: library.groups,
    tags: library.tags,
    lastSyncedAt: library.lastSyncedAt,
  });

  const selection = library.selection;
  const unreadView = selection.kind === 'view' && selection.view === 'unread';
  const starredView = selection.kind === 'view' && selection.view === 'starred';
  const canToggleUnread = !unreadView && !starredView;
  const canMarkAllRead = !starredView && heading.unread > 0;

  const pending = [
    pendingRemoval,
    pendingEdit,
    pendingGroupRemoval,
    pendingTagRename,
    pendingGroupRename,
  ];
  const covered = addOpen || settingsOpen || sidebarOpen || pending.some(Boolean);

  const { codeWrap, showCodeLanguage, highlightCode } = preferences.preferences;
  const readerOptions = useMemo<ReaderOptions>(
    () => ({ codeWrap, showCodeLanguage, highlight: highlightCode }),
    [codeWrap, showCodeLanguage, highlightCode],
  );

  const onSelect = useCallback(
    (next: Selection) => {
      library.selectView(next);
      setSidebarOpen(false);
    },
    [library.selectView],
  );
  const onOpenArticle = useCallback(
    (id: string) => {
      void library.openArticle(id);
    },
    [library.openArticle],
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
          drawerOpen={sidebarOpen}
          onDrawerClose={closeSidebar}
          sidebar={
            <AppSidebar
              library={library}
              onSelect={onSelect}
              onAdd={addOverlay}
              onOpenSettings={openSettings}
              onEditFeed={setPendingEdit}
              onRemove={setPendingRemoval}
              onRenameGroup={openRenameGroup}
              onDeleteGroup={setPendingGroupRemoval}
              onRenameTag={setPendingTagRename}
            />
          }
          list={
            <AppArticleList
              library={library}
              heading={heading}
              canToggleUnread={canToggleUnread}
              canMarkAllRead={canMarkAllRead}
              onOpen={onOpenArticle}
              onAddFeed={addOverlay}
              onOpenSidebar={openSidebar}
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
          onArticleSummaryChange={preferences.setArticleSummary}
          onOpenModeChange={preferences.setOpenMode}
          onLocaleChange={preferences.setLocale}
          onRefreshUnitChange={preferences.setRefreshUnit}
          onRefreshCountChange={preferences.setRefreshCount}
          onTrayShowIconChange={preferences.setTrayShowIcon}
          onTrayShowCountChange={preferences.setTrayShowCount}
          onTrayShowZeroChange={preferences.setTrayShowZero}
          onTrayClickChange={preferences.setTrayClick}
          appInfo={appInfo}
          counts={library.counts}
          feedCount={library.feeds.length}
          transfer={transfer}
          onStorageChanged={() => void library.reload()}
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
          onSave={(groupId, tags) => {
            const feed = pendingEdit;
            if (!feed) return;
            void library.setFeedPlacement(feed.id, groupId, tags);
          }}
        />

        <GroupNameDialog
          group={pendingGroupRename}
          onOpenChange={(open) => {
            if (!open) setPendingGroupRename(null);
          }}
          onSubmit={(group, name) => {
            setPendingGroupRename(null);
            void library.renameGroup(group.id, name);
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

        <MarkAllReadDialog
          // Wait for the first counts so the confirmation names a real number.
          open={tray.confirmOpen && library.counts !== null}
          unread={library.counts?.unread ?? 0}
          onOpenChange={tray.setConfirmOpen}
          onConfirm={tray.confirmMarkAllRead}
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
          onOpenFeed={selectFeed}
        />
      </div>
    </TooltipProvider>
  );
}
