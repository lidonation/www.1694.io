'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import { Link } from '@/components/ui/Link';
import { Button } from '@/components/ui/Button';
import { cx, focusRing } from '@/components/ui/classes';
import { useDrepBudgetBallots } from '@/hooks/useDrepBudgetBallots';
import { BudgetBallotProposals } from '@/components/votes/BudgetBallotProposals';
import type { TimelineApiEntry } from '../../../types/drep-timeline';

type Ballot = NonNullable<TimelineApiEntry['ballot']>;

/** A DRep's whole Ekklesia ballot as one entry; the per-proposal votes load on expand. */
export function BudgetBallotEntry({
  ballot,
  drepId,
  headingId,
}: {
  ballot: Ballot;
  drepId: string;
  headingId?: string;
}) {
  const t = useTranslations('timeline');
  const e = useTranslations('ekklesiaResults');
  const [open, setOpen] = useState(false);
  const result = useDrepBudgetBallots(drepId, open);
  const proposals = result.data?.find(
    (row) => row.ballotId === ballot.id,
  )?.proposals;
  let panel = <p>{e('loading')}</p>;
  if (proposals) panel = <BudgetBallotProposals proposals={proposals} />;
  else if (result.data) panel = <p>{e('empty')}</p>;
  else if (result.isError)
    panel = (
      <>
        <p>{e('ballotsError')}</p>
        <div className="flex">
          <Button variant="secondary" onClick={() => void result.refetch()}>
            {e('retry')}
          </Button>
        </div>
      </>
    );
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="type-body-small gap-space-2 flex min-w-0 flex-col"
    >
      <h4
        id={headingId}
        className="reference-title type-title-sm wrap-anywhere"
      >
        {/^\/cardano-governance-proposals\?/.test(ballot.href) ? (
          <Link href={ballot.href}>{ballot.title}</Link>
        ) : (
          ballot.title
        )}
      </h4>
      <p>
        {t('budgetBallotVoted', {
          voted: ballot.voted,
          total: ballot.total,
        })}
      </p>
      <p className="text-text-secondary">{e('offChain')}</p>
      {drepId ? (
        <>
          <CollapsibleTrigger
            className={cx('min-h-11 self-start underline', focusRing)}
          >
            {t('budgetBallotProposals', { count: ballot.voted })}
          </CollapsibleTrigger>
          <CollapsiblePanel className="gap-space-2 flex flex-col">
            {open ? panel : null}
          </CollapsiblePanel>
        </>
      ) : null}
    </Collapsible>
  );
}
