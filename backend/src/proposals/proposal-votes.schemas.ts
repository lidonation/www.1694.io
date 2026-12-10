import { z } from 'zod';
import { pageNumber, pageSize } from 'src/common/validation';

export const proposalVotesQuerySchema = z.object({
  body: z.enum(['dreps', 'pools', 'committee']).default('dreps'),
  vote: z.enum(['yes', 'no', 'abstain']).optional(),
  // The gateway searches at most 128 characters and rejects control characters.
  q: z
    .string()
    .trim()
    .max(128)
    .refine((q) => !/\p{Cc}/u.test(q), {
      message: 'Search cannot contain control characters',
    })
    .default(''),
  sort: z.enum(['power', 'newest', 'oldest']).default('power'),
  page: pageNumber(1).pipe(z.number().max(1000000)),
  pageSize: pageSize(10, 100),
});
export type ProposalVotesQuery = z.infer<typeof proposalVotesQuerySchema>;
