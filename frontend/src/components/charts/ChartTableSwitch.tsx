'use client';
import { Button } from '@/components/ui/Button';
export function ChartTableSwitch({
  table,
  onChange,
  label,
  action,
  controls,
}: {
  table: boolean;
  onChange: (table: boolean) => void;
  label: string;
  action: string;
  controls: string;
}) {
  return (
    <Button
      variant="text"
      aria-label={label}
      aria-controls={controls}
      aria-pressed={table}
      onClick={() => onChange(!table)}
    >
      {action}
    </Button>
  );
}
