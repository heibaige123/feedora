import IconAlert from '~icons/mingcute/alert-line';
import IconCheck from '~icons/mingcute/check-line';
import IconLink from '~icons/mingcute/link-2-line';
import IconLoader from '~icons/mingcute/loading-3-line';
import IconRss from '~icons/mingcute/rss-line';
import type { ReactElement } from 'react';

import { Badge } from '@/shared/ui/badge';
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group';
import { cn } from '@/shared/lib/utils';
import { useI18n } from '@/shared/i18n';
import type { Candidate } from '@/shared/api/bindings';
import type { DialogState } from '@/modules/feeds/model/addFeed';

interface StatusAreaProps {
  state: DialogState;
  candidates: Candidate[];
  onChoose: (index: number) => void;
}

export function AddFeedStatus({
  state,
  candidates,
  onChoose,
}: StatusAreaProps): ReactElement | null {
  const { t } = useI18n();

  switch (state.kind) {
    case 'idle':
      return null;

    case 'working':
      return (
        <p className="flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
          <IconLoader aria-hidden className="size-[15px] animate-spin" />
          {state.label}
        </p>
      );

    case 'candidates':
      return (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {t('addFeed.candidates', { count: candidates.length })}
          </p>
          <ToggleGroup
            aria-label={t('addFeed.candidatesLabel')}
            orientation="vertical"
            spacing={4}
            value={[String(state.index)]}
            onValueChange={(next) => {
              const chosen = next[0];
              if (chosen === undefined) return;
              const index = Number(chosen);
              if (Number.isInteger(index)) onChoose(index);
            }}
            className="max-h-40 w-full flex-col overflow-y-auto"
          >
            {candidates.map((candidate, index) => (
              <ToggleGroupItem
                key={candidate.url}
                value={String(index)}
                className={cn(
                  'h-auto w-full justify-start gap-2 rounded-md border border-transparent px-2 py-1.5 text-left text-xs font-normal',
                  'aria-pressed:border-border aria-pressed:bg-accent',
                )}
              >
                <IconCheck
                  aria-hidden
                  className={cn(
                    'size-[14px] shrink-0',
                    index === state.index ? 'opacity-100' : 'opacity-0',
                  )}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{candidate.title}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {candidate.url}
                  </span>
                </span>
                <Badge variant="secondary" className="shrink-0 uppercase">
                  {candidate.kind}
                </Badge>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      );

    case 'exists':
      return (
        <p
          className="flex items-start gap-2 rounded-md bg-muted px-2.5 py-2 text-xs"
          aria-live="polite"
        >
          <IconRss aria-hidden className="mt-0.5 size-[15px] shrink-0 text-primary" />
          <span>{t('addFeed.exists', { title: state.title })}</span>
        </p>
      );

    case 'added': {
      const { feed, newArticles, warning } = state.result;
      if (warning !== null) {
        return (
          <div
            role="status"
            className="flex items-start gap-2 rounded-md bg-destructive/10 px-2.5 py-2 text-xs text-destructive"
          >
            <IconAlert aria-hidden className="mt-0.5 size-[15px] shrink-0" />
            <span>
              {t('addFeed.addedWarning', { title: feed.title })}
              <span className="mt-1 block text-[11px] wrap-break-word opacity-80">{warning}</span>
              <span className="mt-1 block text-[11px] opacity-80">{t('addFeed.addedRetry')}</span>
            </span>
          </div>
        );
      }

      return (
        <div
          role="status"
          className="flex items-start gap-2 rounded-md bg-muted px-2.5 py-2 text-xs"
        >
          <IconCheck aria-hidden className="mt-0.5 size-[15px] shrink-0 text-primary" />
          <span>
            {t('addFeed.added', { title: feed.title })}
            <span className="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
              {newArticles > 0
                ? t('addFeed.addedCount', { count: newArticles })
                : t('addFeed.addedEmpty')}
            </span>
          </span>
        </div>
      );
    }

    case 'error':
      return (
        <p
          id="add-feed-error"
          role="alert"
          className="flex items-start gap-2 rounded-md bg-destructive/10 px-2.5 py-2 text-xs text-destructive select-text"
        >
          <IconAlert aria-hidden className="mt-0.5 size-[15px] shrink-0" />
          <span>
            {state.message}
            {state.code === 'parse' ? (
              <span className="mt-1 block text-[11px] opacity-80">{t('addFeed.hintParse')}</span>
            ) : null}
            {state.code === 'network' ? (
              <span className="mt-1 block text-[11px] opacity-80">
                <IconLink aria-hidden className="mr-1 inline size-[13px]" />
                {t('addFeed.hintNetwork')}
              </span>
            ) : null}
          </span>
        </p>
      );

    default:
      return null;
  }
}
