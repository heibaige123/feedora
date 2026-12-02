import { useCallback, useRef, useState } from 'react';

import { addTagName, findGroupByName } from '@/features/taxonomy/lib/taxonomy';
import type { CategorySummary } from '@/shared/api/bindings';

interface UseTaxonomyDraftOptions {
  groups: CategorySummary[];
  groupId: string | null;
  onGroupChange: (groupId: string | null) => void;
  tagNames: string[];
  onTagsChange: (names: string[]) => void;
  onCreateGroup: (name: string) => Promise<CategorySummary | null>;
}

export interface TaxonomyDraft {
  groupDraft: string;
  setGroupDraft: (draft: string) => void;
  commitGroup: (name: string) => Promise<void>;
  resolveGroup: () => Promise<string | null>;
  tagDraft: string;
  setTagDraft: (draft: string) => void;
  commitTag: (name: string) => void;
  resolveTags: () => string[];
  reset: () => void;
}

export function useTaxonomyDraft({
  groups,
  groupId,
  onGroupChange,
  tagNames,
  onTagsChange,
  onCreateGroup,
}: UseTaxonomyDraftOptions): TaxonomyDraft {
  const [groupDraft, setGroupDraft] = useState('');
  const [tagDraft, setTagDraft] = useState('');
  const creatingRef = useRef(false);

  const create = useCallback(
    async (name: string): Promise<string | null> => {
      if (creatingRef.current) return null;
      creatingRef.current = true;
      try {
        const created = await onCreateGroup(name);
        return created?.id ?? null;
      } finally {
        creatingRef.current = false;
      }
    },
    [onCreateGroup],
  );

  const commitGroup = useCallback(
    async (raw: string) => {
      const name = raw.trim();
      if (name === '') return;
      const existing = findGroupByName(groups, name);
      if (existing) {
        onGroupChange(existing.id);
        setGroupDraft('');
        return;
      }
      const createdId = await create(name);
      if (createdId === null) return;
      onGroupChange(createdId);
      setGroupDraft('');
    },
    [create, groups, onGroupChange],
  );

  const resolveGroup = useCallback(async (): Promise<string | null> => {
    const name = groupDraft.trim();
    if (name === '') return groupId;
    const existing = findGroupByName(groups, name);
    if (existing) return existing.id;
    return (await create(name)) ?? groupId;
  }, [create, groupDraft, groupId, groups]);

  const commitTag = useCallback(
    (raw: string) => {
      const next = addTagName(tagNames, raw);
      if (next !== tagNames) onTagsChange(next);
      setTagDraft('');
    },
    [onTagsChange, tagNames],
  );

  const resolveTags = useCallback(() => addTagName(tagNames, tagDraft), [tagDraft, tagNames]);

  const reset = useCallback(() => {
    setGroupDraft('');
    setTagDraft('');
  }, []);

  return {
    groupDraft,
    setGroupDraft,
    commitGroup,
    resolveGroup,
    tagDraft,
    setTagDraft,
    commitTag,
    resolveTags,
    reset,
  };
}
