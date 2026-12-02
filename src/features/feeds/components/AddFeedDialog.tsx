import IconLoader from '~icons/mingcute/loading-3-line';
import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';

import { AddFeedPlacement } from './AddFeedPlacement';
import { AddFeedStatus } from './AddFeedStatus';
import { AddFeedUrlField } from './AddFeedUrlField';
import { DialogCloseButton } from '@/shared/components/DialogCloseButton';
import { Button } from '@/shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog';
import { type DialogState } from '@/features/feeds/model/addFeed';
import { useTaxonomyDraft } from '@/features/taxonomy';
import * as api from '@/shared/api/api';
import { toAppError } from '@/shared/api/ipc';
import { useI18n } from '@/shared/i18n';
import type { AddResult, CategorySummary, TagSummary } from '@/shared/api/bindings';

interface AddFeedDialogProps {
  open: boolean;
  groups: CategorySummary[];
  tags: TagSummary[];
  onOpenChange: (open: boolean) => void;
  onCreateGroup: (name: string) => Promise<CategorySummary | null>;
  onAdded: (result: AddResult, placement: api.FeedPlacement) => void;
  onOpenFeed: (feedId: string) => void;
}

export function AddFeedDialog({
  open,
  groups,
  tags,
  onOpenChange,
  onCreateGroup,
  onAdded,
  onOpenFeed,
}: AddFeedDialogProps): ReactElement {
  const { t } = useI18n();
  const [url, setUrl] = useState('');
  const [state, setState] = useState<DialogState>({ kind: 'idle' });
  const [groupId, setGroupId] = useState<string | null>(null);
  const [tagNames, setTagNames] = useState<string[]>([]);
  const urlRef = useRef<HTMLTextAreaElement | null>(null);

  const drafts = useTaxonomyDraft({
    groups,
    groupId,
    onGroupChange: setGroupId,
    tagNames,
    onTagsChange: setTagNames,
    onCreateGroup,
  });
  const resetDrafts = drafts.reset;

  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      setState({ kind: 'idle' });
      setUrl('');
      setGroupId(null);
      setTagNames([]);
      resetDrafts();
      const active = document.activeElement;
      returnFocusRef.current = active instanceof HTMLElement ? active : null;
      return;
    }
    requestAnimationFrame(() => {
      const target = returnFocusRef.current;
      if (target?.isConnected) target.focus();
    });
  }, [open, resetDrafts]);

  async function submit(forceFeedUrl = false): Promise<void> {
    const trimmed = url.trim();
    if (!trimmed) {
      setState({ kind: 'error', code: 'invalid_input', message: t('addFeed.error.empty') });
      return;
    }
    if (!/^https?:\/\//i.test(trimmed)) {
      setState({
        kind: 'error',
        code: 'invalid_input',
        message: t('addFeed.error.scheme'),
      });
      return;
    }

    if (forceFeedUrl) {
      await add(trimmed);
      return;
    }

    setState({ kind: 'working', label: t('addFeed.discovering') });
    try {
      const discovered = await api.discoverFeed(trimmed);
      if (discovered.candidates.length === 1) {
        const only = discovered.candidates[0];
        if (only) {
          await add(only.url);
          return;
        }
      }
      if (discovered.candidates.length === 0) {
        setState({ kind: 'error', code: 'parse', message: t('addFeed.error.noCandidate') });
        return;
      }
      setState({ kind: 'candidates', candidates: discovered.candidates, index: 0 });
    } catch (cause) {
      const error = toAppError(cause);
      setState({ kind: 'error', code: error.code, message: error.userMessage });
    }
  }

  async function add(target: string): Promise<void> {
    setState({ kind: 'working', label: t('addFeed.fetching') });
    try {
      const result = await api.addFeed(target);
      if (result.alreadyExisted) {
        setState({ kind: 'exists', title: result.feed.title, feedId: result.feed.id });
        return;
      }
      const placement: api.FeedPlacement = {
        groupId: await drafts.resolveGroup(),
        tags: drafts.resolveTags(),
      };
      onAdded(result, placement);
      setState({ kind: 'added', result });
    } catch (cause) {
      const error = toAppError(cause);
      setState({ kind: 'error', code: error.code, message: error.userMessage });
    }
  }

  const busy = state.kind === 'working';
  const added = state.kind === 'added' ? state.result : null;
  const candidates = state.kind === 'candidates' ? state.candidates : [];
  const reset = (): void => {
    setUrl('');
    setState({ kind: 'idle' });
    requestAnimationFrame(() => urlRef.current?.focus());
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (busy ? undefined : onOpenChange(next))}>
      <DialogContent
        className="max-w-[calc(100%-2rem)] gap-4 sm:max-w-[480px]"
        showCloseButton={false}
      >
        <DialogCloseButton />
        <DialogHeader>
          <DialogTitle>{t('addFeed.title')}</DialogTitle>
          <DialogDescription>{t('addFeed.description')}</DialogDescription>
        </DialogHeader>

        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {added !== null ? null : (
            <AddFeedUrlField
              inputRef={urlRef}
              value={url}
              busy={busy}
              invalid={state.kind === 'error'}
              onChange={setUrl}
              onSubmit={(force) => void submit(force)}
            />
          )}

          {added === null ? (
            <AddFeedPlacement
              groups={groups}
              tags={tags}
              groupId={groupId}
              onGroupChange={setGroupId}
              tagNames={tagNames}
              onTagsChange={setTagNames}
              drafts={drafts}
              disabled={busy}
            />
          ) : null}

          <div className={added === null ? 'min-h-[52px]' : undefined}>
            {state.kind === 'idle' ? (
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                {t('addFeed.hint')}
              </p>
            ) : (
              <AddFeedStatus
                state={state}
                candidates={candidates}
                onChoose={(index) => setState({ kind: 'candidates', candidates, index })}
              />
            )}
          </div>

          <DialogFooter className="gap-2">
            {added !== null ? (
              <>
                <Button
                  type="button"
                  autoFocus
                  onClick={() => {
                    onOpenFeed(added.feed.id);
                    onOpenChange(false);
                  }}
                >
                  {t('addFeed.openFeed')}
                </Button>
                <Button type="button" variant="ghost" onClick={reset}>
                  {t('addFeed.addAnother')}
                </Button>
              </>
            ) : state.kind === 'candidates' ? (
              <Button
                type="button"
                disabled={busy}
                onClick={() => {
                  const chosen = candidates[state.index];
                  if (chosen) void add(chosen.url);
                }}
              >
                {t('addFeed.addSelected')}
              </Button>
            ) : state.kind === 'exists' ? (
              <Button
                type="button"
                onClick={() => {
                  onOpenFeed(state.feedId);
                  onOpenChange(false);
                }}
              >
                {t('addFeed.openExisting')}
              </Button>
            ) : (
              <Button type="submit" disabled={busy || url.trim() === ''}>
                {busy ? <IconLoader aria-hidden className="size-[16px] animate-spin" /> : null}
                {t('addFeed.submit')}
              </Button>
            )}
            {added === null ? (
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => onOpenChange(false)}
              >
                {t('common.cancel')}
              </Button>
            ) : null}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
