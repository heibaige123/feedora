import { useCallback, useState } from 'react';

import { useShortcuts } from '@/features/useShortcuts';
import { stepArticleId } from '@/lib/selection';
import type { UseLibrary } from '@/features/useLibrary';

type LibrarySlice = Pick<
  UseLibrary,
  'articles' | 'selectedId' | 'openArticle' | 'closeArticle' | 'refreshAll'
>;

interface AppShortcutsDeps {
  library: LibrarySlice;
  onAdd: () => void;
  onSettings: () => void;
  blocked: boolean;
}

export function useAppShortcuts(deps: AppShortcutsDeps): {
  helpOpen: boolean;
  setHelpOpen: (open: boolean) => void;
} {
  const { library, onAdd, onSettings, blocked } = deps;
  const [helpOpen, setHelpOpen] = useState(false);
  const { articles, selectedId, openArticle, closeArticle, refreshAll } = library;

  const onStep = useCallback(
    (delta: 1 | -1) => {
      const next = stepArticleId(articles, selectedId, delta);
      if (next !== null) void openArticle(next);
    },
    [articles, selectedId, openArticle],
  );

  useShortcuts({
    onAdd,
    onSettings,
    onRefresh: () => void refreshAll(),
    onStep,
    onEscape: closeArticle,
    onHelp: () => setHelpOpen(true),
    blocked,
  });

  return { helpOpen, setHelpOpen };
}
