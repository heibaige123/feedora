import { useEffect, useId, useState } from 'react';
import type { ReactElement } from 'react';

import { OverlayScroll } from '@/shared/components/OverlayScroll';
import { DialogCloseButton } from '@/shared/components/DialogCloseButton';
import { GroupPicker, TagPicker, useTaxonomyDraft } from '@/modules/taxonomy';
import { Button } from '@/shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog';
import { useI18n } from '@/shared/i18n';
import type { CategorySummary, FeedSummary, TagSummary } from '@/shared/api/bindings';

interface FeedEditDialogProps {
  feed: FeedSummary | null;
  groups: CategorySummary[];
  tags: TagSummary[];
  onOpenChange: (open: boolean) => void;
  onCreateGroup: (name: string) => Promise<CategorySummary | null>;
  onSave: (groupId: string | null, tags: string[]) => void;
}

export function FeedEditDialog({
  feed,
  groups,
  tags,
  onOpenChange,
  onCreateGroup,
  onSave,
}: FeedEditDialogProps): ReactElement {
  const { t } = useI18n();
  const groupLabelId = useId();
  const tagLabelId = useId();
  const [draftFor, setDraftFor] = useState<string | null>(null);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [names, setNames] = useState<string[]>([]);

  const drafts = useTaxonomyDraft({
    groups,
    groupId,
    onGroupChange: setGroupId,
    tagNames: names,
    onTagsChange: setNames,
    onCreateGroup,
  });
  const resetDrafts = drafts.reset;

  useEffect(() => {
    if (feed) return;
    setDraftFor(null);
    setGroupId(null);
    setNames([]);
    resetDrafts();
  }, [feed, resetDrafts]);

  if (feed && draftFor !== feed.id) {
    setDraftFor(feed.id);
    setGroupId(feed.categoryId);
    setNames(feed.tags.map((tag) => tag.name));
    resetDrafts();
  }

  const save = (): void => {
    void (async () => {
      const targetGroup = await drafts.resolveGroup();
      onSave(targetGroup, drafts.resolveTags());
      onOpenChange(false);
    })();
  };

  return (
    <Dialog open={feed !== null} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-hidden sm:max-w-[480px]" showCloseButton={false}>
        <DialogCloseButton />
        <DialogHeader>
          <DialogTitle className="truncate">
            {feed?.title ?? t('articles.feedFallback')}
          </DialogTitle>
          <DialogDescription>{t('feedEdit.description')}</DialogDescription>
        </DialogHeader>

        <OverlayScroll
          className="min-h-0 min-w-0"
          contentClassName="flex max-h-[min(60vh,520px)] flex-col gap-5 py-1"
          overflowX="hidden"
        >
          <section className="flex flex-col gap-1.5">
            <h3 id={groupLabelId} className="text-xs font-medium text-muted-foreground">
              {t('taxonomy.group')}
            </h3>
            <GroupPicker
              label={t('taxonomy.group')}
              labelledBy={groupLabelId}
              side="top"
              groups={groups}
              value={groupId}
              onChange={setGroupId}
              draft={drafts.groupDraft}
              onDraftChange={drafts.setGroupDraft}
              onCommit={(name) => void drafts.commitGroup(name)}
            />
          </section>

          <section className="flex flex-col gap-1.5">
            <h3 id={tagLabelId} className="text-xs font-medium text-muted-foreground">
              {t('taxonomy.tags')}
            </h3>
            <TagPicker
              label={t('taxonomy.tags')}
              labelledBy={tagLabelId}
              side="top"
              tags={tags}
              value={names}
              onChange={setNames}
              draft={drafts.tagDraft}
              onDraftChange={drafts.setTagDraft}
              onCommit={drafts.commitTag}
            />
          </section>
        </OverlayScroll>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button type="button" onClick={save}>
            {t('common.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
