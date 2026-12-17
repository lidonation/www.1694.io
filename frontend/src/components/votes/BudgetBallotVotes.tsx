'use client';

import { useId } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { DateValue } from '@/components/formatting/Values';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { useDrepBudgetBallots } from '@/hooks/useDrepBudgetBallots';

const stateLabel = {
  certified: 'certified',
  'historical-final': 'historical',
  live: 'provisional',
} as const;

export function BudgetBallotVotes({ drepId }: { drepId: string }) {
  const t = useTranslations('ekklesiaResults');
  const format = useFormatter();
  const heading = useId();
  const result = useDrepBudgetBallots(drepId);
  function renderHistory() {
    if (result.isError && !result.data)
      return (
        <>
          <p>{t('ballotsError')}</p>
          <Button variant="secondary" onClick={() => void result.refetch()}>
            {t('retry')}
          </Button>
        </>
      );
    if (!result.data) return <p>{t('loading')}</p>;
    if (!result.data.length) return <p>{t('empty')}</p>;
    return (
      <ul className="flex flex-col gap-4">
        {result.data.map((ballot) => (
          <li
            key={`${ballot.cycleHref}:${ballot.ballotId}`}
            className="border-border-subtle flex flex-col gap-2 border-t pt-4"
          >
            <h3 className="type-title-sm">
              <Link href={ballot.cycleHref}>{ballot.title}</Link>
            </h3>
            {ballot.startsAt && ballot.endsAt && (
              <p className="type-body-small">
                {t.rich('period', {
                  start: () => <DateValue value={ballot.startsAt} hideEpoch />,
                  end: () => <DateValue value={ballot.endsAt} hideEpoch />,
                })}
              </p>
            )}
            {ballot.votingPower !== null && (
              <p className="type-body-small">
                {t('ballotPower', {
                  power: format.number(BigInt(ballot.votingPower)),
                })}
              </p>
            )}
            <ul className="flex flex-col gap-2">
              {ballot.proposals.map((proposal) => (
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
          </li>
        ))}
      </ul>
    );
  }
  return (
    <section
      aria-labelledby={heading}
      className="border-border-subtle bg-surface-raised rounded-large mt-6 flex flex-col gap-3 border p-5"
    >
      <h2 id={heading} className="type-title-md">
        {t('ballots')}
      </h2>
      <Badge kind="neutral">{t('offChain')}</Badge>
      {renderHistory()}
    </section>
  );
}
