import type { ReactElement } from 'react';

import { Section } from './primitives';
import { LICENSES } from '../model/licenses';
import { useI18n } from '@/shared/i18n';
import { openExternal } from '@/shared/lib/open';

export function LicensesPanel(): ReactElement {
  const { t } = useI18n();

  return (
    <div className="flex flex-col gap-5">
      <p className="text-[11px] leading-relaxed text-muted-foreground select-text">
        {t('settings.licenses.hint')}
      </p>
      {LICENSES.map((group) => (
        <Section key={group.id} title={t(`settings.licenses.group.${group.id}`)}>
          <ul className="flex flex-col">
            {group.entries.map((entry) => (
              <li key={entry.name}>
                <button
                  type="button"
                  onClick={() => void openExternal(entry.url)}
                  title={entry.url}
                  className="flex w-full min-w-0 items-baseline gap-2 rounded-md px-1.5 py-1 text-left transition-colors outline-none hover:bg-muted focus-visible:bg-accent focus-visible:text-accent-foreground"
                >
                  <span className="min-w-0 flex-1 truncate text-[13px] leading-snug">
                    {entry.name}
                  </span>
                  <span className="shrink-0 text-[11px] leading-snug text-muted-foreground">
                    {entry.license}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      ))}
    </div>
  );
}
