import type { ReactNode } from 'react';
import { Icon } from '@/components/ui/Icon';

export type StepMarkerState = 'done' | 'current' | 'upcoming' | 'problem';

const tone: Record<StepMarkerState, string> = {
  done: 'bg-status-success-bg text-status-success',
  current: 'bg-action-primary text-action-on-primary',
  upcoming: 'bg-surface-sunken',
  problem: 'bg-status-danger-bg text-status-danger',
};

/** The numbered circle in front of a walkthrough step; the trigger text carries the meaning. */
export function StepMarker({
  state,
  number,
}: {
  state: StepMarkerState;
  number: number;
}) {
  let mark: ReactNode = number;
  if (state === 'done') mark = <Icon name="check" size={16} />;
  else if (state === 'problem') mark = <Icon name="circle-alert" size={16} />;
  return (
    <span
      aria-hidden="true"
      data-step-state={state}
      className={`grid size-8 shrink-0 place-items-center rounded-full ${tone[state]}`}
    >
      {mark}
    </span>
  );
}
