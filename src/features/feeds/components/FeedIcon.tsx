import { useState } from 'react';
import type { ReactElement } from 'react';

import { feedIconColor, feedInitial } from '@/features/feeds/lib/feedIcon';
import { cn } from '@/shared/lib/utils';
import { useFeedIcon } from '@/shared/stores/feedIcons';

const BOX = 'size-4 shrink-0';

interface FeedIconProps {
  feedId: string;
  title: string;
  declaredUrl: string | null;
  failed: boolean;
  className?: string;
}

export function FeedIcon({
  feedId,
  title,
  declaredUrl,
  failed,
  className,
}: FeedIconProps): ReactElement {
  const [brokenDeclared, setBrokenDeclared] = useState<string | null>(null);
  const [brokenFetched, setBrokenFetched] = useState<string | null>(null);

  const declared = declaredUrl !== null && brokenDeclared !== declaredUrl ? declaredUrl : null;
  const fetched = useFeedIcon(feedId, declared === null);
  const src =
    declared ??
    (fetched !== null && fetched !== undefined && brokenFetched !== fetched ? fetched : null);

  const ring = failed ? 'ring-1 ring-destructive ring-offset-1 ring-offset-background' : null;

  if (src !== null) {
    return (
      <img
        src={src}
        alt=""
        aria-hidden
        draggable={false}
        referrerPolicy="no-referrer"
        className={cn(BOX, 'rounded-[3px] object-contain', ring, className)}
        onError={() => {
          if (declared !== null) setBrokenDeclared(declared);
          else setBrokenFetched(src);
        }}
      />
    );
  }

  return (
    <span
      aria-hidden
      className={cn(
        BOX,
        'flex items-center justify-center rounded-full text-[9px] font-semibold leading-none text-white',
        ring,
        className,
      )}
      style={{ backgroundColor: feedIconColor(title) }}
    >
      {feedInitial(title)}
    </span>
  );
}
