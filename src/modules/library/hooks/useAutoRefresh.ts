import { useEffect } from 'react';

import {
  autoRefreshDelay,
  readLastAutoRefresh,
  refreshIntervalMinutes,
  writeLastAutoRefresh,
} from '@/shared/lib/autoRefresh';
import type { Preferences } from '@/shared/stores/preferences';

export function useAutoRefresh(preferences: Preferences, run: () => Promise<void>): void {
  const minutes = refreshIntervalMinutes(preferences.refreshUnit, preferences.refreshCount);

  useEffect(() => {
    if (minutes === null) return () => {};

    const interval = minutes * 60_000;
    let repeat: number | undefined;
    let cancelled = false;

    const fire = async (): Promise<void> => {
      if (cancelled) return;
      writeLastAutoRefresh(Date.now());
      await run();
    };

    const first = window.setTimeout(
      () => {
        void fire();
        repeat = window.setInterval(() => void fire(), interval);
      },
      autoRefreshDelay(readLastAutoRefresh(), interval, Date.now()),
    );

    return () => {
      cancelled = true;
      window.clearTimeout(first);
      window.clearInterval(repeat);
    };
  }, [minutes, run]);
}
