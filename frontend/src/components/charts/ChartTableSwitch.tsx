'use client';
import { Button } from '@/components/ui/Button';
import { useRememberedView } from '@/hooks/useSettings';
import { chartViewSetting } from '@/lib/settings/definitions';

/** Whether a chart shows as a table, opening the way the last one was left. */
export function useChartTable() {
  const [view, setView] = useRememberedView(chartViewSetting);
  return [
    view === 'table',
    (table: boolean) => setView(table ? 'table' : 'chart'),
  ] as const;
}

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
