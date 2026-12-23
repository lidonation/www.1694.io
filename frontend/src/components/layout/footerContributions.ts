import type { ReactElement, ReactNode } from 'react';

// Values and labels arrive localized from the owning flow; ADA must not be rounded through a JS number.
export type FooterMetric<Label extends ReactNode = string> = {
  label: Label;
} & (
  | { state: 'loading' | 'unavailable' }
  | { state: 'available'; value: string; observedAt?: string }
  | { state: 'stale'; value: string; observedAt: string }
);

export type FooterContribution = {
  headline: FooterMetric<ReactNode>;
  description?: string;
  groups?: readonly { label: string; metrics: readonly FooterMetric[] }[];
  onRefresh?: () => void | Promise<void>;
  dialog: ReactElement;
};

export type FooterContributions = Partial<
  Record<'translations' | 'sponsorship', FooterContribution>
> & { feedback?: ReactElement };
