'use client';
import { useTranslations } from 'next-intl';
import { useVoterOverview } from '@/components/voters/VoterFrame';
import VoterDelegationHistory from '@/components/voters/VoterDelegationHistory';
import { VoterCurrentDelegation } from '@/components/voters/VoterCurrentDelegation';

export default function Overview() {
  const t = useTranslations('voter');
  const { voterData, retry, fetching } = useVoterOverview();
  return (
    <section aria-labelledby="voter-overview">
      <h2 id="voter-overview" className="sr-only">
        {t('overview')}
      </h2>
      <div className="grid min-w-0 grid-cols-1 gap-8 min-[1536px]:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <VoterCurrentDelegation voterData={voterData} />
        <VoterDelegationHistory
          voterData={voterData}
          onRetry={retry}
          fetching={fetching}
        />
      </div>
    </section>
  );
}
