import { Group, Panel, usePanelRef } from 'react-resizable-panels';
import type { Layout, LayoutChangedMeta } from 'react-resizable-panels';
import { useEffect, useRef, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';

import { ColumnSeparator } from '@/components/ColumnSeparator';
import { SidebarDrawer } from '@/components/SidebarDrawer';
import type { ListWidthControl } from '@/features/useListWidth';
import type { SidebarWidthControl } from '@/features/useSidebarWidth';
import { useI18n } from '@/i18n';
import {
  LIST_WIDTH_DEFAULT,
  LIST_WIDTH_MIN,
  READER_MIN_WIDTH,
  SIDEBAR_WIDTH_DEFAULT,
  SIDEBAR_WIDTH_MAX,
  SIDEBAR_WIDTH_MIN,
} from '@/lib/layout';

interface AppLayoutProps {
  sidebar: ReactNode;
  list: ReactNode;
  reader: ReactNode;
  sidebarWidth: SidebarWidthControl;
  listWidth: ListWidthControl;
  viewportWidth: number;
  isDrawer: boolean;
  isThreePane: boolean;
  drawerOpen: boolean;
  onDrawerClose: () => void;
}

export function AppLayout({
  sidebar,
  list,
  reader,
  sidebarWidth,
  listWidth,
  viewportWidth,
  isDrawer,
  isThreePane,
  drawerOpen,
  onDrawerClose,
}: AppLayoutProps): ReactElement {
  if (isDrawer) {
    return (
      <div className="flex h-full min-h-0 w-full">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">{list}</div>
        {reader}
        <SidebarDrawer open={drawerOpen} onClose={onDrawerClose}>
          {sidebar}
        </SidebarDrawer>
      </div>
    );
  }

  if (isThreePane) {
    return (
      <ThreePane
        sidebar={sidebar}
        list={list}
        reader={reader}
        sidebarWidth={sidebarWidth}
        listWidth={listWidth}
        viewportWidth={viewportWidth}
      />
    );
  }

  return (
    <div className="flex h-full min-h-0 w-full">
      <div
        className="flex min-h-0 shrink-0 border-r border-border"
        style={{ width: sidebarWidth.width }}
      >
        {sidebar}
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">{list}</div>
      {reader}
    </div>
  );
}

interface ThreePaneProps {
  sidebar: ReactNode;
  list: ReactNode;
  reader: ReactNode;
  sidebarWidth: SidebarWidthControl;
  listWidth: ListWidthControl;
  viewportWidth: number;
}

// Group accepts only Panel/Separator children, which is why the breakpoints
// render different trees instead of hiding columns with CSS.
function ThreePane({
  sidebar,
  list,
  reader,
  sidebarWidth,
  listWidth,
  viewportWidth,
}: ThreePaneProps): ReactElement {
  const { t } = useI18n();
  const sidebarPanel = usePanelRef();
  const listPanel = usePanelRef();
  const engaged = useRef<'sidebar' | 'list' | null>(null);

  // The library stores percentages; convert the px preferences once on mount.
  const [initialLayout] = useState<Layout>(() => {
    const total = Math.max(1, viewportWidth);
    const sidebarPercent = (sidebarWidth.width / total) * 100;
    const listPercent = (listWidth.width / total) * 100;
    return {
      sidebar: sidebarPercent,
      list: listPercent,
      reader: Math.max(0, 100 - sidebarPercent - listPercent),
    };
  });

  const toPixels = (percent: number): number => Math.round((percent / 100) * viewportWidth);

  useEffect(() => {
    const panel = listPanel.current;
    if (!panel) return undefined;
    // Constraints are rebuilt after the axis width changes; resizing in the same
    // frame would clamp to the previous maxSize.
    const id = window.requestAnimationFrame(() => {
      panel.resize(listWidth.width);
    });
    return () => window.cancelAnimationFrame(id);
  }, [listWidth.max, listWidth.width, listPanel]);

  const commitLayout = (layout: Layout, meta: LayoutChangedMeta): void => {
    const source = engaged.current;
    engaged.current = null;
    if (!meta.isUserInteraction || source === null) return;
    const requested = meta.requestedLayout ?? layout;
    if (source === 'sidebar') {
      sidebarWidth.commit(toPixels(requested.sidebar ?? layout.sidebar ?? 0));
    } else {
      listWidth.commit(toPixels(requested.list ?? layout.list ?? 0));
    }
  };

  return (
    <Group onLayoutChanged={commitLayout} defaultLayout={initialLayout}>
      <Panel
        id="sidebar"
        panelRef={sidebarPanel}
        groupResizeBehavior="preserve-pixel-size"
        defaultSize={SIDEBAR_WIDTH_DEFAULT}
        minSize={SIDEBAR_WIDTH_MIN}
        maxSize={SIDEBAR_WIDTH_MAX}
        className="flex min-h-0 flex-col"
        style={{ overflow: 'hidden' }}
      >
        {sidebar}
      </Panel>

      <ColumnSeparator
        label={t('sidebar.resizeWidth')}
        panel={sidebarPanel}
        min={SIDEBAR_WIDTH_MIN}
        max={SIDEBAR_WIDTH_MAX}
        resetWidth={SIDEBAR_WIDTH_DEFAULT}
        onCommit={sidebarWidth.commit}
        onEngage={() => {
          engaged.current = 'sidebar';
        }}
      />

      <Panel
        id="list"
        panelRef={listPanel}
        groupResizeBehavior="preserve-pixel-size"
        defaultSize={LIST_WIDTH_DEFAULT}
        minSize={LIST_WIDTH_MIN}
        maxSize={listWidth.max}
        className="flex min-h-0 flex-col"
        style={{ overflow: 'hidden' }}
      >
        {list}
      </Panel>

      <ColumnSeparator
        label={t('articles.resizeWidth')}
        panel={listPanel}
        min={LIST_WIDTH_MIN}
        max={listWidth.max}
        resetWidth={LIST_WIDTH_DEFAULT}
        onCommit={listWidth.commit}
        onEngage={() => {
          engaged.current = 'list';
        }}
      />

      <Panel
        id="reader"
        minSize={READER_MIN_WIDTH}
        className="flex min-h-0 flex-col"
        style={{ overflow: 'hidden' }}
      >
        {reader}
      </Panel>
    </Group>
  );
}
