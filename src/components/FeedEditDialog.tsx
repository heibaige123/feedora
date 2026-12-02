import { useEffect, useId, useState } from 'react';
import type { ReactElement } from 'react';

import { OverlayScroll } from '@/components/OverlayScroll';
import { DialogCloseButton } from '@/components/DialogCloseButton';
import { GroupPicker, TagPicker } from '@/components/TaxonomyPicker';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { useTaxonomyDraft } from '@/features/useTaxonomyDraft';
import { useI18n } from '@/i18n';
import type { CategorySummary, FeedSummary, TagSummary } from '@/bindings';

interface FeedEditDialogProps {
  feed: FeedSummary | null;
  groups: CategorySummary[];
  tags: TagSummary[];
  onOpenChange: (open: boolean) => void;
  onCreateGroup: (name: string) => Promise<CategorySummary | null>;
  onSave: (groupId: string | null, tags: string[], paused: boolean) => void;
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
  const [paused, setPaused] = useState(false);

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
    setPaused(false);
    resetDrafts();
  }, [feed, resetDrafts]);

  if (feed && draftFor !== feed.id) {
    setDraftFor(feed.id);
    setGroupId(feed.categoryId);
    setNames(feed.tags.map((tag) => tag.name));
    setPaused(feed.isPaused);
    resetDrafts();
  }

  const save = (): void => {
    void (async () => {
      const targetGroup = await drafts.resolveGroup();
      onSave(targetGroup, drafts.resolveTags(), paused);
      onOpenChange(false);
    })();
  };

  return (
    <Dialog open={feed !== null} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-hidden" showCloseButton={false}>
        <DialogCloseButton />
        <DialogHeader>
          <DialogTitle className="truncate">
            {feed?.title ?? t('articles.feedFallback')}
          </DialogTitle>
          <DialogDescription>{t('feedEdit.description')}</DialogDescription>
        </DialogHeader>

        <OverlayScroll
          className="min-h-0"
          contentClassName="flex max-h-[min(60vh,520px)] flex-col gap-5 py-1"
        >
          <section className="flex flex-col gap-1.5">
            <h3 id={groupLabelId} className="text-xs font-medium text-muted-foreground">
              {t('taxonomy.group')}
            </h3>
            <GroupPicker
              label={t('taxonomy.group')}
              labelledBy={groupLabelId}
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
              tags={tags}
              value={names}
              onChange={setNames}
              draft={drafts.tagDraft}
              onDraftChange={drafts.setTagDraft}
              onCommit={drafts.commitTag}
            />
          </section>

          <section className="flex items-center justify-between gap-4 border-t border-border pt-4">
            <div className="min-w-0">
              <p className="text-[13px] leading-tight">{t('feedEdit.paused')}</p>
              <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                {t('feedEdit.pausedHint')}
              </p>
            </div>
            <Switch
              aria-label={t('feedEdit.paused')}
              size="sm"
              checked={paused}
              onCheckedChange={setPaused}
              className="shrink-0"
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
