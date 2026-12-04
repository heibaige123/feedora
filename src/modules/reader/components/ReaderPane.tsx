import { memo, useMemo } from 'react';
import type { ReactElement } from 'react';

import { ReaderColumn } from './ReaderColumn';
import type { ReaderProps } from './Reader';
import { setArticlePosition } from '@/shared/api/api';
import { rememberPosition } from '@/shared/stores/reading-position';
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
  // Both toggles act on the row while the detail is still loading: the toolbar
  // never has to sit greyed out waiting for `article_get`.
  const target = library.detail ?? selectedArticle;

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
        if (target) void library.toggleStar(target);
      }}
      onToggleRead={() => {
        if (target) void library.toggleRead(target);
      }}
      onSavePosition={(articleId, ratio) => {
        // Locally first: the detail cache would otherwise hand an older ratio back
        // when the same article is reopened from memory later in the session.
        rememberPosition(articleId, ratio);
        // A few writes a minute while scrolling, so a failure stays silent: the cost
        // is one lost scroll, not a banner over the text.
        setArticlePosition(articleId, ratio).catch(() => undefined);
      }}
    />
  );
});
