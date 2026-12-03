import type { ReactElement, ReactNode } from 'react';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { Switch } from '@/shared/ui/switch';

export function Section({ title, children }: { title: string; children: ReactNode }): ReactElement {
  return (
    <section className="flex min-w-0 flex-col gap-2.5">
      <h3 className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
        {title}
      </h3>
      <div className="flex min-w-0 flex-col gap-2.5">{children}</div>
    </section>
  );
}

interface RowProps {
  label: string;
  description?: string;
  value?: string;
  children?: ReactNode;
}

export function Row({ label, description, value, children }: RowProps): ReactElement {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] leading-tight">{label}</p>
        {description ? (
          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {value !== undefined ? (
        <p className="shrink-0 text-xs text-muted-foreground tabular-nums">{value}</p>
      ) : (
        children
      )}
    </div>
  );
}

interface BlockRowProps {
  label: string;
  hint?: string;
  children: ReactNode;
}

export function BlockRow({ label, hint, children }: BlockRowProps): ReactElement {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <p className="text-[13px] leading-tight">{label}</p>
        {hint ? <p className="shrink-0 text-[11px] text-muted-foreground">{hint}</p> : null}
      </div>
      {children}
    </div>
  );
}

interface ToggleProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function Toggle({ label, checked, onChange }: ToggleProps): ReactElement {
  return <Switch aria-label={label} size="sm" checked={checked} onCheckedChange={onChange} />;
}

/// Every control a settings row can place on its right shares this width, so the
/// select, the number field and the action buttons form one column.
export const CONTROL_WIDTH = 'w-36';

interface DropdownProps<T extends string> {
  ariaLabel: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

export function Dropdown<T extends string>({
  ariaLabel,
  options,
  value,
  onChange,
}: DropdownProps<T>): ReactElement {
  return (
    <Select
      items={options.map((option) => ({ value: option.value, label: option.label }))}
      value={value}
      onValueChange={(next) => {
        const chosen = options.find((option) => option.value === next);
        if (chosen) onChange(chosen.value);
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label={ariaLabel}
        className={`h-7 ${CONTROL_WIDTH} shrink-0 rounded-lg! text-[13px]`}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent
        align="end"
        alignItemWithTrigger={false}
        sideOffset={4}
        className="rounded-xl p-1 shadow-none"
      >
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value} className="h-8 pl-2 text-[13px]">
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
