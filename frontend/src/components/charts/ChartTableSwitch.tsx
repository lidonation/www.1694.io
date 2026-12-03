'use client';
import { Button } from '@/components/ui/Button';
export function ChartTableSwitch({
  table,
  onChange,
  label,
  action,
  controls,
  description,
}: {
  table: boolean;
  onChange: (table: boolean) => void;
  label: string;
  action: string;
  controls: string;
  description: string;
}) {
  return (
    <>
      <Button
        variant="text"
        aria-label={label}
        aria-controls={controls}
        aria-describedby={`${controls}-view`}
        onClick={() => onChange(!table)}
      >
        {action}
      </Button>
      <p id={`${controls}-view`} aria-live="polite" className="sr-only">
        {description}
      </p>
    </>
  );
}
