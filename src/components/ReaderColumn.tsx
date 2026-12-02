import type { ReactElement } from 'react';

import { Reader } from '@/components/Reader';
import type { ReaderProps } from '@/components/Reader';
import { cn } from '@/lib/utils';

interface ReaderColumnProps extends ReaderProps {
  selected: boolean;
}

export function ReaderColumn({ selected, ...reader }: ReaderColumnProps): ReactElement {
  return (
    <div
      className={cn(
        'h-full min-h-0 min-w-0 flex-1 flex-col bg-background',
        selected
          ? 'fixed inset-0 z-30 flex min-[1080px]:static min-[1080px]:z-auto min-[1080px]:flex'
          : 'hidden min-[1080px]:flex',
      )}
    >
      <Reader {...reader} />
    </div>
  );
}
