'use client';

import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { Link } from '@/components/ui/Link';
import type { z } from 'zod';
import type { budgetBallotsSchema } from '@/lib/ekklesiaResults';

export type BudgetBallot = z.infer<typeof budgetBallotsSchema>[number];

const stateLabel = {
  certified: 'certified',
  'historical-final': 'historical',
  live: 'provisional',
} as const;

/** One DRep's vote on each proposal of an Ekklesia ballot, with each result's state. */
export function BudgetBallotProposals({
  proposals,
}: {
  proposals: BudgetBallot['proposals'];
}) {
  const t = useTranslations('ekklesiaResults');
  return (
    <ul className="flex flex-col gap-2">
      {proposals.map((proposal) => (
        <li
          key={proposal.id}
          className="type-body-small flex flex-wrap items-baseline gap-x-3"
        >
          <Link href={`/cardano-governance-proposals/${proposal.id}`}>
            {proposal.title}
          </Link>
          {proposal.votes.map((vote) => (
            <Badge key={vote} kind="neutral">
              {t(vote)}
            </Badge>
          ))}
          {proposal.resultState && (
            <span>{t(stateLabel[proposal.resultState])}</span>
          )}
        </li>
      ))}
    </ul>
  );
}
