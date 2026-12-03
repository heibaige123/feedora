import type { ReactElement } from 'react';

import { Dropdown, Row, Section, Toggle } from './primitives';
import { useI18n } from '@/shared/i18n';
import type { Preferences, TrayClick } from '@/shared/stores/preferences';

const CLICK_VALUES: readonly TrayClick[] = ['menu', 'window'];

export function MenuBarPanel({
  preferences,
  onShowIconChange,
  onShowCountChange,
  onShowZeroChange,
  onClickChange,
}: {
  preferences: Preferences;
  onShowIconChange: (show: boolean) => void;
  onShowCountChange: (show: boolean) => void;
  onShowZeroChange: (show: boolean) => void;
  onClickChange: (click: TrayClick) => void;
}): ReactElement {
  const { t } = useI18n();

  return (
    <Section title={t('settings.menuBar.title')}>
      <Row label={t('settings.menuBar.showIcon')} description={t('settings.menuBar.showIcon.hint')}>
        <Toggle
          label={t('settings.menuBar.showIcon')}
          checked={preferences.trayShowIcon}
          onChange={onShowIconChange}
        />
      </Row>
      <Row
        label={t('settings.menuBar.showCount')}
        description={t('settings.menuBar.showCount.hint')}
      >
        <Toggle
          label={t('settings.menuBar.showCount')}
          checked={preferences.trayShowCount}
          onChange={onShowCountChange}
        />
      </Row>
      <Row label={t('settings.menuBar.showZero')} description={t('settings.menuBar.showZero.hint')}>
        <Toggle
          label={t('settings.menuBar.showZero')}
          checked={preferences.trayShowZero}
          onChange={onShowZeroChange}
        />
      </Row>
      <Row label={t('settings.menuBar.click')} description={t('settings.menuBar.click.hint')}>
        <Dropdown
          ariaLabel={t('settings.menuBar.click')}
          options={CLICK_VALUES.map((value) => ({
            value,
            label: t(`settings.menuBar.click.${value}`),
          }))}
          value={preferences.trayClick}
          onChange={onClickChange}
        />
      </Row>
    </Section>
  );
}
