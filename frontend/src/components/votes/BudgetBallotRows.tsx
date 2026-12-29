'use client';

import { useFormatter, useTranslations } from 'next-intl';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import { DateValue } from '@/components/formatting/Values';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { cx, focusRing } from '@/components/ui/classes';
import { useDrepBudgetBallots } from '@/hooks/useDrepBudgetBallots';
import { BudgetBallotProposals } from './BudgetBallotProposals';

const card =
  'border-border-subtle bg-surface-raised rounded-large flex flex-col gap-space-3 border p-space-5';

/** Off-chain Ekklesia ballots as rows of the Votes list, one per ballot. */
export function BudgetBallotRows({ drepId }: { drepId: string }) {
  const t = useTranslations('ekklesiaResults');
  const format = useFormatter();
  const result = useDrepBudgetBallots(drepId);
  if (result.isError && !result.data)
    return (
      <li data-votes-offchain="" className={card}>
        <p>{t('ballotsError')}</p>
        <div className="flex">
          <Button variant="secondary" onClick={() => void result.refetch()}>
            {t('retry')}
          </Button>
        </div>
      </li>
    );
  if (!result.data)
    return (
      <li data-votes-offchain="" className={card}>
        <p>{t('loading')}</p>
      </li>
    );
  return result.data.map((ballot) => (
    <li
      key={`${ballot.cycleHref}:${ballot.ballotId}`}
      data-votes-offchain=""
      className={card}
    >
      <div className="flex">
        <Badge kind="neutral">{t('offChain')}</Badge>
      </div>
      <h3 className="type-title-sm">
        <Link href={ballot.cycleHref}>{ballot.title}</Link>
      </h3>
      <p className="type-body-small">
        {t('votedOn', {
          count: ballot.proposals.length,
        })}
      </p>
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
      <Collapsible className="gap-space-2 flex flex-col">
        <CollapsibleTrigger
          className={cx(
            'type-body-small min-h-11 self-start underline',
            focusRing,
          )}
        >
          {t('showProposals', { count: ballot.proposals.length })}
        </CollapsibleTrigger>
        <CollapsiblePanel keepMounted>
          <BudgetBallotProposals proposals={ballot.proposals} />
        </CollapsiblePanel>
      </Collapsible>
    </li>
  ));
}
