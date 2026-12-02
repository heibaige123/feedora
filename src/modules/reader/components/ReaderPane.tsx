import { memo, useMemo } from 'react';
import type { ReactElement } from 'react';

import { ReaderColumn } from './ReaderColumn';
import type { ReaderProps } from './Reader';
import type { UseLibrary } from '@/modules/library';

interface ReaderPaneProps {
  library: UseLibrary;
  options: ReaderProps['options'];
  openMode: ReaderProps['openMode'];
  covered: boolean;
}

export const ReaderPane = memo(function ReaderPane({
  library,
  options,
  openMode,
  covered,
}: ReaderPaneProps): ReactElement {
  const selectedArticle = useMemo(
    () => library.articles.find((article) => article.id === library.selectedId) ?? null,
    [library.articles, library.selectedId],
  );
  const starTarget = library.detail ?? selectedArticle;

  return (
    <ReaderColumn
      selected={library.selectedId !== null}
      detail={library.detail}
      row={selectedArticle}
      options={options}
      detailLoading={library.detailLoading}
      openMode={openMode}
      covered={covered}
      hasFeeds={library.feeds.length > 0}
      listEmpty={!library.loading && library.articles.length === 0}
      onClose={library.closeArticle}
      onToggleStar={() => {
        if (starTarget) void library.toggleStar(starTarget);
      }}
      onToggleRead={() => {
        if (library.detail) void library.toggleRead(library.detail);
      }}
    />
  );
});
