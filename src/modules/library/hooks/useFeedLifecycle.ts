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
  setFeedPlacement: (feedId: string, groupId: string | null, tags: string[]) => Promise<void>;
  setError: Dispatch<SetStateAction<AppError | null>>;
}

// Adding and removing a feed both end in the same place: refresh the sidebar and
// land on a list that still exists.
export function useFeedLifecycle({
  reload,
  selectView,
  closeArticle,
  setSelection,
  setFeedPlacement,
  setError,
}: FeedLifecycleOptions): Pick<UseLibrary, 'afterFeedAdded' | 'removeFeed'> {
  const afterFeedAdded: UseLibrary['afterFeedAdded'] = useCallback(
    async (result, placement) => {
      // `setFeedPlacement` is the one writer for group + tags (and it clears a group
      // when the id is null, which a second copy would have to remember to do).
      if (placement) await setFeedPlacement(result.feed.id, placement.groupId, placement.tags);
      else await reload();
      selectView({ kind: 'feed', feedId: result.feed.id });
    },
    [reload, selectView, setFeedPlacement],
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
