import { useId } from 'react';
import type { ReactElement } from 'react';

import { GroupPicker, TagPicker } from '@/features/taxonomy';
import type { TaxonomyDraft } from '@/features/taxonomy';
import { useI18n } from '@/shared/i18n';
import type { CategorySummary, TagSummary } from '@/shared/api/bindings';

interface AddFeedPlacementProps {
  groups: CategorySummary[];
  tags: TagSummary[];
  groupId: string | null;
  onGroupChange: (groupId: string | null) => void;
  tagNames: string[];
  onTagsChange: (names: string[]) => void;
  drafts: TaxonomyDraft;
  disabled: boolean;
}

export function AddFeedPlacement({
  groups,
  tags,
  groupId,
  onGroupChange,
  tagNames,
  onTagsChange,
  drafts,
  disabled,
}: AddFeedPlacementProps): ReactElement {
  const { t } = useI18n();
  const groupLabelId = useId();
  const tagLabelId = useId();

  return (
    <div className="grid grid-cols-2 gap-2">
      <div className="flex min-w-0 flex-col gap-1">
        <span id={groupLabelId} className="text-[11px] text-muted-foreground">
          {t('taxonomy.group')}
        </span>
        <GroupPicker
          label={t('taxonomy.group')}
          labelledBy={groupLabelId}
          groups={groups}
          value={groupId}
          onChange={onGroupChange}
          draft={drafts.groupDraft}
          onDraftChange={drafts.setGroupDraft}
          onCommit={(name) => void drafts.commitGroup(name)}
          side="top"
          disabled={disabled}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <span id={tagLabelId} className="text-[11px] text-muted-foreground">
          {t('taxonomy.tags')}
        </span>
        <TagPicker
          label={t('taxonomy.tags')}
          labelledBy={tagLabelId}
          tags={tags}
          value={tagNames}
          onChange={onTagsChange}
          draft={drafts.tagDraft}
          onDraftChange={drafts.setTagDraft}
          onCommit={drafts.commitTag}
          side="top"
          disabled={disabled}
        />
      </div>
    </div>
  );
}
