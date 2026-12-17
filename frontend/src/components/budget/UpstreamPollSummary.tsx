'use client';
import type { ReactNode } from 'react';
import type { z } from 'zod';
import { DateValue } from '@/components/formatting/Values';
import type { syncedProposalPoll } from '@/lib/syncedProposal';
import { useProposalCardTranslations } from './useProposalCardTranslations';

/** Ekklesia's reported result for a synced proposal, on the card and the detail page. */
export function UpstreamPollSummary({
  poll,
}: {
  poll: z.infer<typeof syncedProposalPoll>;
}) {
  const t = useProposalCardTranslations();
  let state: ReactNode;
  if (poll.state === 'certified')
    state = poll.certifiedAt
      ? t.rich('upstreamCertifiedOn', {
          date: () => <DateValue value={poll.certifiedAt ?? ''} hideEpoch />,
        })
      : t('upstreamCertified');
  else
    state = t(
      poll.state === 'historical-final'
        ? 'upstreamHistorical'
        : 'upstreamProvisional',
    );
  return (
    <div className="type-body-small">
      {poll.yesShare !== null && (
        <p>{t('upstreamYesShare', { share: poll.yesShare / 100 })}</p>
      )}
      <p>{t('upstreamResponses', { count: poll.responses })}</p>
      <p>{state}</p>
    </div>
  );
}
