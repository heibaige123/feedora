import { useCallback } from 'react';
import type { Dispatch, SetStateAction } from 'react';

import * as api from '@/shared/api/api';
import { toAppError } from '@/shared/api/ipc';
import type { Selection } from '@/shared/lib/selection';
import type { UseLibrary } from '../model/libraryTypes';
import type { AppError } from '@/shared/api/bindings';

interface FeedLifecycleOptions {
  reload: () => Promise<void>;
  selectView: (selection: Selection) => void;
  closeArticle: () => void;
  setSelection: (selection: Selection) => void;
  setError: Dispatch<SetStateAction<AppError | null>>;
}

// Adding and removing a feed both end in the same place: refresh the sidebar and
// land on a list that still exists.
export function useFeedLifecycle({
  reload,
  selectView,
  closeArticle,
  setSelection,
  setError,
}: FeedLifecycleOptions): Pick<UseLibrary, 'afterFeedAdded' | 'removeFeed'> {
  const afterFeedAdded: UseLibrary['afterFeedAdded'] = useCallback(
    async (result, placement) => {
      await api.placeFeed(result.feed.id, placement).catch((cause: unknown) => {
        setError(toAppError(cause));
      });
      await reload();
      selectView({ kind: 'feed', feedId: result.feed.id });
    },
    [reload, selectView, setError],
  );

  const removeFeed = useCallback(
    async (feedId: string) => {
      try {
        await api.removeFeed(feedId);
        closeArticle();
        // The removed feed may be the one on screen: fall back to the whole library.
        setSelection({ kind: 'view', view: 'all' });
        await reload();
      } catch (cause) {
        setError(toAppError(cause));
      }
    },
    [closeArticle, reload, setError, setSelection],
  );

  return { afterFeedAdded, removeFeed };
}
