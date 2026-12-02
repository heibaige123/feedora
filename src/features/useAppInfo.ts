import { useEffect, useState } from 'react';

import { commands } from '@/bindings';
import type { AppInfo } from '@/bindings';

export function useAppInfo(): AppInfo | null {
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);

  useEffect(() => {
    void commands
      .appInfo()
      .then(setAppInfo)
      .catch(() => undefined);
  }, []);

  return appInfo;
}
