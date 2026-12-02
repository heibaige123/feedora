import { useEffect, useState } from 'react';

import { commands } from '@/shared/api/bindings';
import type { AppInfo } from '@/shared/api/bindings';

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
