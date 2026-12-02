import { useEffect } from 'react';

import { events } from '@/shared/api/bindings';

export function useSettingsMenuCommand(onOpen: () => void): void {
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void events.feedoraOpenSettings
      .listen(() => onOpen())
      .then((stop) => {
        unlisten = stop;
      });
    return () => {
      unlisten?.();
    };
  }, [onOpen]);
}
