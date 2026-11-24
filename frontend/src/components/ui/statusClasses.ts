import type { StatusKind } from './feedback.types';

export const statusClasses: Record<StatusKind, string> = {
  neutral: 'bg-border-subtle text-text-primary',
  info: 'border-status-info bg-status-info-bg text-status-info',
  success: 'border-status-success bg-status-success-bg text-status-success',
  warning: 'border-status-warning bg-status-warning-bg text-status-warning',
  danger: 'border-status-danger bg-status-danger-bg text-status-danger',
};
