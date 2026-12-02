import type { ReactElement } from 'react';

import { NameDialog } from '@/shared/components/NameDialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/ui/alert-dialog';
import { useI18n } from '@/shared/i18n';
import type { CategorySummary, FeedSummary, TagSummary } from '@/shared/api/bindings';

export function GroupNameDialog({
  prompt,
  onOpenChange,
  onSubmit,
}: {
  prompt: { name: string; group: CategorySummary | null } | null;
  onOpenChange: (open: boolean) => void;
  onSubmit: (name: string, group: CategorySummary | null) => void;
}): ReactElement {
  const { t } = useI18n();

  return (
    <NameDialog
      open={prompt !== null}
      initialName={prompt?.name ?? ''}
      title={prompt?.group ? t('groupName.rename') : t('groupName.new')}
      description={t('groupName.description')}
      placeholder={t('groupName.placeholder')}
      inputLabel={t('nameDialog.groupNameLabel')}
      onOpenChange={onOpenChange}
      onSubmit={(name) => onSubmit(name, prompt?.group ?? null)}
    />
  );
}

export function TagNameDialog({
  tag,
  onOpenChange,
  onSubmit,
}: {
  tag: TagSummary | null;
  onOpenChange: (open: boolean) => void;
  onSubmit: (tag: TagSummary, name: string) => void;
}): ReactElement {
  const { t } = useI18n();

  return (
    <NameDialog
      open={tag !== null}
      initialName={tag?.name ?? ''}
      title={t('tagName.title')}
      description={t('tagName.description')}
      placeholder={t('tagName.placeholder')}
      inputLabel={t('nameDialog.tagNameLabel')}
      onOpenChange={onOpenChange}
      onSubmit={(name) => {
        if (tag) onSubmit(tag, name);
      }}
    />
  );
}

export function RemoveFeedDialog({
  feed,
  onOpenChange,
  onConfirm,
}: {
  feed: FeedSummary | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: (feed: FeedSummary) => void;
}): ReactElement {
  const { t } = useI18n();

  return (
    <AlertDialog open={feed !== null} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('removeFeed.title', { title: feed?.title ?? '' })}</AlertDialogTitle>
          <AlertDialogDescription>{t('removeFeed.body')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              if (feed) onConfirm(feed);
            }}
          >
            {t('common.delete')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function RemoveGroupDialog({
  group,
  onOpenChange,
  onConfirm,
}: {
  group: CategorySummary | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: (group: CategorySummary) => void;
}): ReactElement {
  const { t } = useI18n();

  return (
    <AlertDialog open={group !== null} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('removeGroup.title', { name: group?.name ?? '' })}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('removeGroup.body', { count: group?.feedCount ?? 0 })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              if (group) onConfirm(group);
            }}
          >
            {t('sidebar.group.remove')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
