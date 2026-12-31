'use client';
import { useQuery } from '@tanstack/react-query';
import axios from '@/services/axiosInstance';
import { budgetBallotsSchema } from '@/lib/ekklesiaResults';

export const drepBudgetBallotsQuery = (id: string) => ({
  queryKey: ['drepBudgetBallots', id],
  queryFn: async ({ signal }: { signal: AbortSignal }) =>
    budgetBallotsSchema.parse(
      (
        await axios.get(
          `/dreps/${encodeURIComponent(id)}/budget-ballot-votes`,
          { signal },
        )
      ).data,
    ),
});

export function useDrepBudgetBallots(id: string, enabled = true) {
  return useQuery({
    ...drepBudgetBallotsQuery(id),
    enabled: Boolean(id) && enabled,
  });
}
