import type { SelectOption } from '@/components/ui/SelectButton';

type CycleChoice = {
  slug: string;
  label: string;
  state: string;
  position: number;
  round?: 'vote' | 'grant' | 'record';
};

export function cycleOptions(
  cycles: readonly CycleChoice[],
  labels: { state: (state: string) => string; vote: string; grant: string },
): SelectOption[] {
  const grouped = cycles.some((c) => c.round === 'grant');
  return [...cycles]
    .sort(
      (a, b) =>
        Number(a.round === 'grant') - Number(b.round === 'grant') ||
        b.position - a.position,
    )
    .map((c) => ({
      value: c.slug,
      label: `${c.label} · ${labels.state(c.state)}`,
      ...(grouped
        ? { group: c.round === 'grant' ? labels.grant : labels.vote }
        : {}),
    }));
}
