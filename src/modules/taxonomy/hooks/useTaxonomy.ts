import { useCallback, useMemo, useState } from 'react';

import * as api from '@/shared/api/api';
import { toAppError } from '@/shared/api/ipc';
import type { AppError, CategorySummary, TagSummary } from '@/shared/api/bindings';

interface UseTaxonomyOptions {
  reload: () => Promise<void>;
  setError: (error: AppError) => void;
}

export interface Taxonomy {
  groups: CategorySummary[];
  tags: TagSummary[];
  load: () => Promise<void>;
  createGroup: (name: string) => Promise<CategorySummary | null>;
  renameGroup: (groupId: string, name: string) => Promise<void>;
  removeGroup: (groupId: string) => Promise<void>;
  setFeedGroup: (feedId: string, groupId: string | null) => Promise<void>;
  setFeedTags: (feedId: string, tagNames: string[]) => Promise<void>;
  setFeedPlacement: (feedId: string, groupId: string | null, tagNames: string[]) => Promise<void>;
  renameTag: (tagId: string, name: string) => Promise<void>;
  reorderGroups: (groupIds: string[]) => Promise<void>;
  reorderFeeds: (feedIds: string[]) => Promise<void>;
}

export function useTaxonomy({ reload, setError }: UseTaxonomyOptions): Taxonomy {
  const [groups, setGroups] = useState<CategorySummary[]>([]);
  const [tags, setTags] = useState<TagSummary[]>([]);

  const load = useCallback(async () => {
    const [nextGroups, nextTags] = await Promise.all([api.listGroups(), api.listTags()]);
    setGroups(nextGroups);
    setTags(nextTags);
  }, []);

  const run = useCallback(
    async (action: () => Promise<unknown>) => {
      try {
        await action();
        await reload();
      } catch (cause) {
        setError(toAppError(cause));
      }
    },
    [reload, setError],
  );

  const createGroup = useCallback(
    async (name: string): Promise<CategorySummary | null> => {
      try {
        const group = await api.createGroup(name);
        await reload();
        return group;
      } catch (cause) {
        setError(toAppError(cause));
        return null;
      }
    },
    [reload, setError],
  );

  const renameGroup = useCallback(
    (groupId: string, name: string) => run(() => api.renameGroup(groupId, name)),
    [run],
  );

  const removeGroup = useCallback((groupId: string) => run(() => api.removeGroup(groupId)), [run]);

  const setFeedGroup = useCallback(
    (feedId: string, groupId: string | null) => run(() => api.setFeedGroup(feedId, groupId)),
    [run],
  );

  const setFeedTags = useCallback(
    (feedId: string, tagNames: string[]) => run(() => api.setFeedTags(feedId, tagNames)),
    [run],
  );

  // Group and tags are independent writes: doing them in sequence paid for two full
  // reloads (feeds, groups, tags and the article list) to save one feed edit.
  const setFeedPlacement = useCallback(
    async (feedId: string, groupId: string | null, tagNames: string[]) => {
      try {
        await Promise.all([api.setFeedGroup(feedId, groupId), api.setFeedTags(feedId, tagNames)]);
        await reload();
      } catch (cause) {
        setError(toAppError(cause));
      }
    },
    [reload, setError],
  );

  const renameTag = useCallback(
    (tagId: string, name: string) => run(() => api.renameTag(tagId, name)),
    [run],
  );

  const reorderGroups = useCallback(
    (groupIds: string[]) => run(() => api.reorderGroups(groupIds)),
    [run],
  );

  const reorderFeeds = useCallback(
    (feedIds: string[]) => run(() => api.reorderFeeds(feedIds)),
    [run],
  );

  return useMemo(
    () => ({
      groups,
      tags,
      load,
      createGroup,
      renameGroup,
      removeGroup,
      setFeedGroup,
      setFeedTags,
      setFeedPlacement,
      renameTag,
      reorderGroups,
      reorderFeeds,
    }),
    [
      groups,
      tags,
      load,
      createGroup,
      renameGroup,
      removeGroup,
      setFeedGroup,
      setFeedTags,
      setFeedPlacement,
      renameTag,
      reorderGroups,
      reorderFeeds,
    ],
  );
}
