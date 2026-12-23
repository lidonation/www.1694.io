import type { IconName } from '@/components/ui/Icon';
import type { TransactionState } from '@/lib/transactions/status';

type Look = { icon: IconName; text: string; fill: string; spin?: boolean };

const waiting: Look = {
  icon: 'loader-circle',
  text: 'text-status-info',
  fill: 'bg-action-primary',
  spin: true,
};
const landed = {
  text: 'text-status-success',
  fill: 'bg-action-primary',
} as const;
const lost: Look = {
  icon: 'circle-x',
  text: 'text-status-danger',
  fill: 'bg-status-danger',
};
const late: Look = {
  icon: 'circle-alert',
  text: 'text-status-warning',
  fill: 'bg-status-warning',
};

export const stateLook: Record<TransactionState, Look> = {
  checking: waiting,
  waiting,
  held: waiting,
  slow: late,
  unknown: late,
  block: { ...landed, icon: 'check' },
  settled: { ...landed, icon: 'lock', fill: 'bg-status-success' },
  refused: lost,
  dropped: lost,
};
