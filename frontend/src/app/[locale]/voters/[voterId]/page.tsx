'use client';
import { useTranslations } from 'next-intl';
import { useVoterOverview } from '@/components/voters/VoterFrame';
import VoterDelegationHistory from '@/components/voters/VoterDelegationHistory';
import { VoterCurrentDelegation } from '@/components/voters/VoterCurrentDelegation';
import { VoterEarlyPayments } from '@/components/voters/VoterEarlyPayments';

export default function Overview() {
  const t = useTranslations('voter');
  const { address, voterData, retry, fetching } = useVoterOverview();
  return (
    <section
      aria-labelledby="voter-overview"
      className="gap-space-6 flex min-w-0 flex-col"
    >
      <h2 id="voter-overview" className="sr-only">
        {t('overview')}
      </h2>
      <div className="wide:gap-space-5 wide:grid-cols-12 wide:[&>section:first-child]:col-span-4 wide:[&>section:last-child]:col-span-8 gap-space-6 grid min-w-0 grid-cols-1">
        <VoterCurrentDelegation voterData={voterData} />
        <VoterDelegationHistory
          voterData={voterData}
          onRetry={retry}
          fetching={fetching}
        />
      </div>
      <VoterEarlyPayments address={address} />
    </section>
  );
}
