'use client';
import { useQuery } from '@tanstack/react-query';
import axiosInstance from '@/services/axiosInstance';
import { z } from 'zod';
const amount = z
  .string()
  .regex(/^\d+(\.\d+)?$/)
  .nullable();
const side = z.object({
  count: z.number().int().nonnegative(),
  powerAda: amount,
  sharePercent: amount,
  unknownPowerCount: z.number().int().nonnegative(),
});
const tally = z.object({
  proposalId: z.string(),
  pollId: z.string(),
  state: z.enum(['live', 'final', 'pending']),
  snapshot: z.string().nullable(),
  shareBasis: z.literal('known_power'),
  totalPowerAda: amount,
  yes: side,
  no: side,
  responders: z.array(
    z.object({
      id: z.string(),
      drepId: z.string(),
      vote: z.boolean(),
      createdAt: z.string().nullable(),
      powerAda: amount,
      sharePercent: amount,
    }),
  ),
});
export const useProposalPollTally = (proposalId: string | undefined) =>
  useQuery({
    queryKey: ['proposalPollTally', proposalId],
    queryFn: async () =>
      tally.parse(
        (await axiosInstance.get(`/actions-proposals/${proposalId}/poll/tally`))
          .data,
      ),
    enabled: !!proposalId,
    staleTime: 0,
    retry: 1,
  });
