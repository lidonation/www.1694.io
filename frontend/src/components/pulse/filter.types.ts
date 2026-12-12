import type { PulseFilters } from './types';
export interface PulseSelection {
  kind: 'drep' | 'action';
  id: string;
  label: string;
}
export interface ResolvedPulseFilters {
  filters: PulseFilters;
  selections: PulseSelection[];
}
