'use client';
import { useQuery } from '@tanstack/react-query';
import axios from '@/services/axiosInstance';
import { budgetBallotsSchema } from '@/lib/ekklesiaResults';

export function useDrepBudgetBallots(id: string, enabled = true) {
  return useQuery({
    queryKey: ['drepBudgetBallots', id],
    queryFn: async ({ signal }) =>
      budgetBallotsSchema.parse(
        (
          await axios.get(
            `/dreps/${encodeURIComponent(id)}/budget-ballot-votes`,
            { signal },
          )
        ).data,
      ),
    enabled: Boolean(id) && enabled,
  });
}
