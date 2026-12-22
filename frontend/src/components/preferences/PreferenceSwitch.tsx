'use client';

import { Switch, SwitchThumb } from '@ui-sdk/react/switch';
import { cx, focusRing } from '@/components/ui/classes';

export function PreferenceSwitch({
  label,
  descriptionId,
  checked,
  onChange,
}: {
  label: string;
  descriptionId?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Switch
      aria-label={label}
      aria-describedby={descriptionId}
      checked={checked}
      onCheckedChange={onChange}
      className={cx(
        'border-border-control bg-surface-sunken data-checked:bg-action-primary rounded-pill relative h-6 w-10 shrink-0 cursor-pointer border',
        focusRing,
      )}
    >
      <SwitchThumb className="bg-text-secondary data-checked:bg-action-on-primary rounded-pill absolute inset-s-0.5 top-0.5 size-4.5 data-checked:inset-s-auto data-checked:inset-e-0.5" />
    </Switch>
  );
}
