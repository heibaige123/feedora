import type { ReactElement } from 'react';

import { Dropdown, Row, Section } from './primitives';
import { Input } from '@/shared/ui/input';
import { useI18n } from '@/shared/i18n';
import { MIN_REFRESH_MINUTES, maxCountFor, refreshIntervalMinutes } from '@/shared/lib/autoRefresh';
import type { RefreshUnit } from '@/shared/lib/autoRefresh';

const UNIT_VALUES: readonly RefreshUnit[] = ['off', 'hour', 'day', 'week', 'minute'];

type ActiveUnit = Exclude<RefreshUnit, 'off'>;

const UNIT_SUFFIX = {
  hour: 'settings.refresh.suffix.hour',
  day: 'settings.refresh.suffix.day',
  week: 'settings.refresh.suffix.week',
  minute: 'settings.refresh.suffix.minute',
} as const;

export function RefreshPanel({
  unit,
  count,
  onUnitChange,
  onCountChange,
}: {
  unit: RefreshUnit;
  count: number;
  onUnitChange: (unit: RefreshUnit) => void;
  onCountChange: (count: number) => void;
}): ReactElement {
  const { t } = useI18n();

  return (
    <Section title={t('settings.refresh.title')}>
      <Row label={t('settings.refresh.auto')} description={t('settings.refresh.auto.hint')}>
        <Dropdown
          ariaLabel={t('settings.refresh.unitLabel')}
          options={UNIT_VALUES.map((value) => ({
            value,
            label:
              value === 'off' ? t('settings.refresh.off') : t(`settings.refresh.unit.${value}`),
          }))}
          value={unit}
          onChange={onUnitChange}
        />
      </Row>

      {unit === 'off' ? null : (
        <IntervalRow unit={unit} count={count} onCountChange={onCountChange} />
      )}
    </Section>
  );
}

function IntervalRow({
  unit,
  count,
  onCountChange,
}: {
  unit: ActiveUnit;
  count: number;
  onCountChange: (count: number) => void;
}): ReactElement {
  const { t } = useI18n();

  const suffix = t(UNIT_SUFFIX[unit], { count });
  const minutes = refreshIntervalMinutes(unit, count) ?? MIN_REFRESH_MINUTES;

  return (
    <Row
      label={t('settings.refresh.interval')}
      description={t('settings.refresh.every', {
        count,
        unit: suffix,
        minutes: t('settings.refresh.minutes', { count: minutes }),
      })}
    >
      <div className="flex shrink-0 items-center gap-1.5">
        <Input
          type="number"
          inputMode="numeric"
          min={unit === 'minute' ? MIN_REFRESH_MINUTES : 1}
          max={maxCountFor(unit)}
          step={1}
          value={String(count)}
          aria-label={t('settings.refresh.intervalInput', { unit: suffix })}
          className="h-7 w-20 text-right text-[13px]! tabular-nums"
          onChange={(event) => {
            const next = Number(event.target.value);
            if (!Number.isFinite(next) || next < 1) return;
            onCountChange(next);
          }}
        />
        <span className="text-xs text-muted-foreground">{suffix}</span>
      </div>
    </Row>
  );
}
