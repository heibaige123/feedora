import type { ReactElement } from 'react';

import { CONTROL_WIDTH, Dropdown, Row, Section } from './primitives';
import { Input } from '@/shared/ui/input';
import { useI18n } from '@/shared/i18n';
import { MIN_REFRESH_MINUTES, maxCountFor } from '@/shared/lib/autoRefresh';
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
      <Row label={t('settings.refresh.auto')}>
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

  // The unit lives inside the field so this box is exactly as wide as the frequency
  // `Dropdown` above it (`w-36`). The native spinner is hidden: it sat against the
  // unit and read as a second control. Arrow keys still step the value.
  return (
    <Row label={t('settings.refresh.interval')}>
      <div
        className={`flex h-7 ${CONTROL_WIDTH} shrink-0 items-center rounded-lg border border-input bg-transparent pr-2 pl-2.5 transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30`}
      >
        <Input
          type="number"
          inputMode="numeric"
          min={unit === 'minute' ? MIN_REFRESH_MINUTES : 1}
          max={maxCountFor(unit)}
          step={1}
          value={String(count)}
          aria-label={t('settings.refresh.intervalInput', { unit: suffix })}
          className="h-full min-w-0 flex-1 appearance-none rounded-none border-0 bg-transparent p-0 text-left text-[13px]! tabular-nums shadow-none focus-visible:ring-0 dark:bg-transparent [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          onChange={(event) => {
            const next = Number(event.target.value);
            if (!Number.isFinite(next) || next < 1) return;
            onCountChange(next);
          }}
        />
        <span className="shrink-0 text-xs text-muted-foreground">{suffix}</span>
      </div>
    </Row>
  );
}
