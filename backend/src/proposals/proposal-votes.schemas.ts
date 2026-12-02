import { z } from 'zod';
import { pageNumber, pageSize } from 'src/common/validation';

export const proposalVotesQuerySchema = z.object({
  body: z.enum(['dreps', 'pools', 'committee']).default('dreps'),
  vote: z.enum(['yes', 'no', 'abstain']).optional(),
  q: z.string().trim().max(200).default(''),
  sort: z.enum(['power', 'newest', 'oldest']).default('power'),
  page: pageNumber(1).pipe(z.number().max(1000000)),
  pageSize: pageSize(10, 100),
});
export type ProposalVotesQuery = z.infer<typeof proposalVotesQuerySchema>;
